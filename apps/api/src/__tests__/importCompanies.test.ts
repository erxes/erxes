import { describe, expect, it } from 'vite-plus/test';
import { storeServerFile } from '~/modules/files/files.service';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('importing companies', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('reads register numbers from a Mongolian header, leading zeros kept', async () => {
    const file = await storeServerFile(t.ids.org, {
      name: 'companies.csv',
      contentType: 'text/csv',
      body: Buffer.from('Нэр,Регистрийн дугаар\nТуул ХХК,0550123\n'),
    });

    const { id } = await t
      .owner()
      .transfer.createImport({ recordType: 'company', fileId: file.id });

    await settle();
    await t.owner().transfer.startImport({ id });
    await settle();

    const { data } = await t.owner().companies.list({ search: '0550123' });

    expect(data).toMatchObject([{ primaryName: 'Туул ХХК', registrationNumber: '0550123' }]);
  });
});
