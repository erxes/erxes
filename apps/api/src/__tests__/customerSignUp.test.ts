import { describe, expect, it } from 'vite-plus/test';
import { aMinuteLater, lastCode, useCustomers } from './customerAuth.fixture';
import { useTestDatabase } from './db';

/** Sign-up forms, and the customer fields customers fill in themselves (decision 42). */
describe('customer sign-up', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useCustomers();

  it("opens nobody's records to a phone that is only a second number of two customers", async () => {
    await t.owner().organizations.update({ country: 'MN' });

    const wife = await t
      .owner()
      .customers.create({ firstName: 'Oyun', primaryPhone: '94440001', phones: ['94443322'] });

    const husband = await t.owner().customers.create({
      firstName: 'Ganbat',
      primaryPhone: '94440002',
      phones: ['+97694443322'],
    });

    const signedIn = await t.app().join('+97694443322', 'phone', { firstName: 'Ganbat' });

    expect(signedIn.created).toBe(true);
    expect([wife.id, husband.id]).not.toContain(signedIn.customer.id);

    await aMinuteLater();
    expect((await t.app().signIn('+97694443322', 'phone')).customer.id).toBe(signedIn.customer.id);

    const son = await t
      .owner()
      .customers.create({ firstName: 'Temuulen', primaryPhone: '94440003', phones: ['94445566'] });

    expect((await t.app().join('+97694445566', 'phone')).customer.id).toBe(son.id);
  });

  // Before the next test adds a required field.
  it("keeps staff's data when a customer erxes knew signs up", async () => {
    const known = await t.owner().customers.create({
      firstName: 'Saraa',
      primaryEmail: 'known@example.com',
    });

    const { api } = t.app();

    await api.customerAuth.signUp({
      kind: 'email',
      value: 'known@example.com',
      firstName: 'Someone else',
      lastName: 'Gantulga',
    });

    expect(
      await api.customerAuth.confirmSignUp({
        kind: 'email',
        value: 'known@example.com',
        code: await lastCode('known@example.com'),
      }),
    ).toMatchObject({
      created: false,
      customer: { id: known.id, firstName: 'Saraa', lastName: 'Gantulga' },
    });
  });

  it('turns a lead who signs up into a customer, once', async () => {
    const owner = t.owner();
    const address = { kind: 'email', value: 'lead@example.com' } as const;

    const lead = await owner.customers.create({
      firstName: 'Bold',
      primaryEmail: address.value,
      state: 'lead',
    });

    const { api } = t.app();

    await api.customerAuth.signUp({ ...address, firstName: 'Bold' });

    // Sending the code proves nothing yet.
    expect((await owner.customers.get({ id: lead.id })).state).toBe('lead');

    const confirmed = await api.customerAuth.confirmSignUp({
      ...address,
      code: await lastCode(address.value),
    });

    expect(confirmed).toMatchObject({ created: false, customer: { id: lead.id } });

    const customer = await owner.customers.get({ id: lead.id });

    expect(customer.state).toBe('customer');
    expect(customer.convertedAt).not.toBeNull();

    // Signing up again only signs in: a customer staff made a lead again stays one.
    await owner.customers.update({ id: lead.id, state: 'lead' });
    await aMinuteLater();
    await api.customerAuth.signUp({ ...address, firstName: 'Bold' });
    await api.customerAuth.confirmSignUp({ ...address, code: await lastCode(address.value) });
    expect((await owner.customers.get({ id: lead.id })).state).toBe('lead');
  });

  it('checks the sign-up form against the fields customers may fill in', async () => {
    const owner = t.owner();

    const size = await owner.dataFields.create({
      recordType: 'core.customer',
      key: 'shoeSize',
      label: 'Shoe size',
      type: 'number',
      settings: { required: true, customerEditable: true },
    });

    const secret = await owner.dataFields.create({
      recordType: 'core.customer',
      key: 'creditLimit',
      label: 'Credit limit',
      type: 'number',
    });

    // Only customer fields customers can type in can be theirs.
    await expect(
      owner.dataFields.create({
        recordType: 'core.company',
        key: 'teamSize',
        label: 'Team size',
        type: 'number',
        settings: { customerEditable: true },
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      owner.dataFields.update({
        id: secret.id,
        type: 'number',
        settings: { customerEditable: true },
      }),
    ).resolves.toMatchObject({ settings: { customerEditable: true } });
    await owner.dataFields.update({ id: secret.id, settings: {} });
    await expect(
      owner.dataFields.create({
        recordType: 'core.customer',
        key: 'manager',
        label: 'Manager',
        type: 'member',
        settings: { customerEditable: true },
      }),
    ).rejects.toMatchObject({ status: 400 });

    const { api } = t.app();

    expect(await api.customerAuth.fields()).toEqual({
      data: [
        expect.objectContaining({
          id: size.id,
          key: 'shoeSize',
          label: 'Shoe size',
          type: 'number',
          required: true,
        }),
      ],
    });

    const form = { kind: 'email', value: 'shoes@example.com' } as const;

    await expect(api.customerAuth.signUp({ ...form, firstName: 'Anu' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_FIELD',
      data: { fieldId: size.id },
    });
    await expect(
      api.customerAuth.signUp({
        ...form,
        firstName: 'Anu',
        values: { shoeSize: 38, creditLimit: 1_000_000 },
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_FIELD', data: { fieldId: secret.id } });
    await expect(
      api.customerAuth.signUp({ ...form, firstName: 'Anu', values: { shoeSize: 'big' } }),
    ).rejects.toMatchObject({ status: 400 });

    await api.customerAuth.signUp({ ...form, firstName: 'Anu', values: { shoeSize: 38 } });

    const joined = await api.customerAuth.confirmSignUp({
      ...form,
      code: await lastCode('shoes@example.com'),
    });

    expect(joined.customer).toMatchObject({ firstName: 'Anu', values: { shoeSize: 38 } });

    // Staff's own fields stay out of the customer's sight and reach.
    await owner.customers.update({ id: joined.customer.id, values: { creditLimit: 500 } });

    const me = t.app({ token: joined.accessToken }).api;

    expect((await me.customerAccount.me({})).values).toEqual({ shoeSize: 38 });
    expect(
      await me.customerAccount.update({ lastName: 'Dorj', values: { shoeSize: 39 } }),
    ).toMatchObject({ lastName: 'Dorj', values: { shoeSize: 39 } });
    await expect(
      me.customerAccount.update({ values: { creditLimit: 9_000_000 } }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_FIELD' });
    expect((await owner.customers.get({ id: joined.customer.id })).values).toMatchObject({
      shoeSize: 39,
      creditLimit: 500,
    });
  });
});
