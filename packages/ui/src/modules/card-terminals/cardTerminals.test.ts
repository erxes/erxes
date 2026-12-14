import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { type CardTerminal, chargeCard, settleCardTerminal } from './cardTerminals';

/** A call the till's page made to a bank's app. */
interface Call {
  url: string;
  method: string;
  body: string;
  mode: RequestMode | undefined;
}

/**
 * The banks' apps on this computer: `answer` answers each call, as JSON unless it is a Response,
 * and an error it throws is an app that does not answer. Returns the calls, in order.
 */
const bankApps = (answer: (call: Call) => unknown) => {
  const calls: Call[] = [];

  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit = {}) => {
    const call = {
      url: String(input),
      method: init.method ?? 'GET',
      body: init.body ? await new Response(init.body).text() : '',
      mode: init.mode,
    };

    calls.push(call);

    const answered = answer(call);

    return answered instanceof Response ? answered : Response.json(answered);
  });

  return calls;
};

/** What a call sent as JSON. */
const sentJson = (call: Call | undefined): unknown => JSON.parse(call?.body ?? '');

/** What a call to Golomt's app sent, from the base64 JSON in its address. */
const sentToGolomt = (call: Call | undefined): unknown =>
  JSON.parse(atob(call?.url.split('?data=')[1] ?? ''));

const base64 = (text: string) =>
  btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCodePoint(byte)).join(''));

const khan: CardTerminal = { key: 'khanbank-terminal', settings: {} };
const golomt: CardTerminal = { key: 'golomt-terminal', settings: { terminalId: '13152634' } };

/** ₮1,500.50 in möngö. */
const sale = { amount: 150_050, currency: 'MNT', reference: '123456789012' };

/** Khan Bank's app: running, and answering each sale `answer`. */
const khanApp = (answer: unknown) =>
  bankApps(({ url }) => (url.endsWith('/ajax/get-status-info') ? { status_code: 'ok' } : answer));

/** Golomt's, TDB's or Capitron's app: running, and answering each request `answer`. */
const runningApp = (answer: unknown) => bankApps(({ mode }) => (mode === 'no-cors' ? {} : answer));

afterEach(() => vi.unstubAllGlobals());

describe("Khan Bank's app", () => {
  it('charges the sale in tögrög once the app says it runs', async () => {
    const response = { response_code: '000', response_msg: 'Approved', rrn: '612345678901' };
    const calls = khanApp({ status: true, response });

    await expect(chargeCard(khan, sale)).resolves.toEqual({
      status: 'approved',
      reply: response,
      receipt: null,
    });
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'GET http://localhost:27028/ajax/get-status-info',
      'POST http://localhost:27028',
    ]);
    expect(sentJson(calls[1])).toEqual({
      service_name: 'doSaleTransaction',
      service_params: { db_ref_no: '123456789012', amount: '1500.5', vatps_bill_type: '1' },
    });
  });

  it.each([
    [
      { status: true, response: { response_code: '051', response_msg: 'Хүрэлцэхгүй' } },
      'Хүрэлцэхгүй',
    ],
    [
      { status: false, response: { Exception: { ErrorMessage: 'Terminal busy' } } },
      'Terminal busy',
    ],
    [{ status: true, response: { response_code: '055' } }, 'Code 055'],
  ])('passes on the bank’s refusal, in its words when it gives any', async (answer, reason) => {
    khanApp(answer);

    await expect(chargeCard(khan, sale)).resolves.toEqual({ status: 'declined', reason });
  });

  it('settles the terminal under the reference, approved as old POS read it', async () => {
    const calls = khanApp({ status: true, response: { response_code: true, total: '3000' } });

    await expect(settleCardTerminal(khan, '202612141830')).resolves.toMatchObject({
      status: 'approved',
      reply: { response_code: true, total: '3000' },
    });
    expect(sentJson(calls[1])).toEqual({
      service_name: 'doSettlement',
      service_params: { db_ref_no: '202612141830' },
    });
  });

  it('sends nothing while the app says it does not run', async () => {
    const calls = bankApps(() => ({ status_code: 'terminal not connected' }));

    await expect(chargeCard(khan, sale)).resolves.toEqual({
      status: 'unreachable',
      reason: 'Khan Bank\'s app says {"status_code":"terminal not connected"}',
    });
    expect(calls).toHaveLength(1);
  });
});

describe("Golomt Bank's app", () => {
  it('charges the sale in möngö, as base64 JSON in the address', async () => {
    const result = { responseCode: '00', responseDesc: 'Approved', rrn: '612345678901' };
    const calls = runningApp({ PosResult: JSON.stringify(result) });

    await expect(chargeCard(golomt, sale)).resolves.toEqual({
      status: 'approved',
      reply: result,
      receipt: null,
    });
    expect(calls[0]).toMatchObject({ url: 'http://localhost:8500', mode: 'no-cors' });
    expect(calls[1]?.url).toMatch(/^http:\/\/localhost:8500\/requestToPos\/message\?data=/);
    expect(sentToGolomt(calls[1])).toEqual({
      operationCode: '1',
      amount: '150050',
      requestID: '123456789012',
      terminalID: '13152634',
      portNo: '9',
      bandWidth: '115200',
      timeout: '540000',
      currencyCode: '496',
      cMode: '',
      cMode2: '',
      additionalData: '',
      cardEntryMode: '',
      fileData: '',
    });
  });

  it('passes on the bank’s refusal', async () => {
    runningApp({ PosResult: JSON.stringify({ responseCode: '05', responseDesc: 'Do not honor' }) });

    await expect(chargeCard(golomt, sale)).resolves.toEqual({
      status: 'declined',
      reason: 'Do not honor',
    });
  });

  it("settles the terminal on its serial port and reads the bank's receipt", async () => {
    const receipt = 'Нэгтгэл: 2 гүйлгээ, ₮3,000';

    const calls = runningApp({
      PosResult: JSON.stringify({ responseCode: '00', data: base64(receipt) }),
    });

    const onPort7 = { ...golomt, settings: { ...golomt.settings, devicePort: '7' } };

    await expect(settleCardTerminal(onPort7, '1')).resolves.toMatchObject({
      status: 'approved',
      receipt,
    });
    expect(sentToGolomt(calls[1])).toMatchObject({
      operationCode: '59',
      amount: '0',
      requestID: '0',
      portNo: '7',
    });
  });
});

describe.each(['tdb-terminal', 'capitron-terminal'] as const)('%s app', (key) => {
  const terminal: CardTerminal = { key, settings: {} };

  it('charges the sale in tögrög and settles with a form', async () => {
    const calls = runningApp({ ecrResult: { RespCode: '00', AuthCode: 'A12345' } });

    await expect(chargeCard(terminal, sale)).resolves.toEqual({
      status: 'approved',
      reply: { RespCode: '00', AuthCode: 'A12345' },
      receipt: null,
    });
    await expect(settleCardTerminal(terminal, '1')).resolves.toMatchObject({ status: 'approved' });
    expect(
      calls.filter(({ mode }) => mode !== 'no-cors').map(({ url, body }) => `${url} ${body}`),
    ).toEqual([
      'http://localhost:8088/ecrt1000 operation=Sale&ecrRefNo=123456789012&amount=1500.5',
      'http://localhost:8088/ecrt1000 operation=Settlement&hostIndex=0&ecrRefNo=0',
    ]);
  });

  it('shows all the app answered for a refusal', async () => {
    runningApp({ ecrResult: { RespCode: '51' } });

    await expect(chargeCard(terminal, sale)).resolves.toEqual({
      status: 'declined',
      reason: '{"RespCode":"51"}',
    });
  });
});

describe('every bank', () => {
  it.each([khan, golomt])('sends nothing to an app that does not answer: %o', async (terminal) => {
    const calls = bankApps(() => {
      throw new TypeError('Failed to fetch');
    });

    await expect(chargeCard(terminal, sale)).resolves.toEqual({
      status: 'unreachable',
      reason: 'Failed to fetch',
    });
    expect(calls).toHaveLength(1);
  });

  it.each([
    [new DOMException('signal timed out', 'TimeoutError'), 'signal timed out'],
    [new Response('Bad gateway', { status: 502, statusText: 'Bad Gateway' }), '502 Bad Gateway'],
    [new Response('<html>Approved?</html>'), 'Unexpected token'],
    [{ ok: true }, 'Unexpected answer: {"ok":true}'],
  ])('says the card may be charged when no readable answer comes', async (answer, reason) => {
    bankApps(({ url }) => {
      if (url.endsWith('/ajax/get-status-info')) return { status_code: 'ok' };

      if (answer instanceof DOMException) throw answer;

      return answer;
    });

    const outcome = await chargeCard(khan, sale);

    expect(outcome.status).toBe('unknown');
    expect(outcome).toHaveProperty('reason', expect.stringContaining(reason));
  });

  it('calls the app where the connection says it listens', async () => {
    const calls = runningApp({ ecrResult: { RespCode: '00' } });

    const terminal: CardTerminal = {
      key: 'tdb-terminal',
      settings: { address: 'http://127.0.0.1:9100' },
    };

    await chargeCard(terminal, sale);

    expect(calls.map(({ url }) => url)).toEqual([
      'http://127.0.0.1:9100',
      'http://127.0.0.1:9100/ecrt1000',
    ]);
  });

  it('refuses a sale no terminal takes, before calling any app', async () => {
    const calls = bankApps(() => ({}));

    await expect(chargeCard(khan, { ...sale, currency: 'USD' })).rejects.toThrow('tögrög');
    await expect(chargeCard(khan, { ...sale, reference: '#10023' })).rejects.toThrow('1 to 12');
    await expect(chargeCard(khan, { ...sale, reference: '1234567890123' })).rejects.toThrow(
      '1 to 12',
    );
    await expect(chargeCard(khan, { ...sale, amount: 0 })).rejects.toThrow('more than nothing');
    await expect(settleCardTerminal(khan, 'today')).rejects.toThrow('1 to 12');
    await expect(
      chargeCard({ key: 'golomt-terminal', settings: { terminalId: '' } }, sale),
    ).rejects.toThrow('terminal ID');
    expect(calls).toEqual([]);
  });
});
