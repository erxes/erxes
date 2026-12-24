import { needs } from './policyRules';

/**
 * Payments and eBarimt in the access map (`./policies`): members set them up
 * on Settings › Payments and Integrations; plugins take payments with their
 * `payments:*` scopes.
 */
export const PAYMENT_ACCESS = {
  // Banks: the organisation's accounts. Seeing them and sending money are two
  // permissions (connecting one is Settings › Integrations'); no plugin or
  // API key reaches them.
  'banks.connections': needs('banks.view'),
  'banks.accounts': needs('banks.view'),
  'banks.account': needs('banks.view'),
  'banks.statement': needs('banks.view'),
  'banks.transfers': needs('banks.view'),
  'banks.transfer': needs('banks.transfer'),
  'banks.taxpayer': needs('banks.view'),
  'banks.taxInvoices': needs('banks.view'),
  'payments.gateways': { member: 'payments.manage', plugin: 'payments:read' },
  'payments.quickQrDistricts': needs('payments.manage'),
  'payments.createInvoice': { member: 'payments.manage', plugin: 'payments:write' },
  'payments.recordPayment': { member: 'payments.manage', plugin: 'payments:write' },
  'payments.importInvoice': needs('payments.manage'),
  'payments.getInvoice': { member: 'payments.manage', plugin: 'payments:read' },
  'payments.cancelInvoice': { member: 'payments.manage', plugin: 'payments:write' },
  'payments.invoices': needs('payments.manage'),
  'payments.refund': { member: 'payments.refund', plugin: 'payments:write' },
  'payments.refunds': { member: 'payments.manage', plugin: 'payments:read' },
  'payments.settleRefund': needs('payments.refund'),
  'payments.settings': needs('payments.manage'),
  'payments.saveSettings': needs('payments.manage'),
  'payments.payTestInvoice': needs('payments.manage'),
  // Any member or plugin lists the configs, so a plugin's settings pick one as its `ebarimtId`:
  // a merchant's name and tax number are on every receipt. Changing them takes integrations.manage.
  'ebarimt.configs': { member: 'any', plugin: 'payments:read' },
  'ebarimt.createConfig': needs('integrations.manage'),
  'ebarimt.updateConfig': needs('integrations.manage'),
  'ebarimt.removeConfig': needs('integrations.manage'),
  'ebarimt.testConnection': needs('integrations.manage'),
  // Seeing receipts is its own permission; sending one again stays payments.manage.
  'ebarimt.receipt': { member: 'ebarimt.view', plugin: 'payments:read' },
  'ebarimt.receipts': { member: 'ebarimt.view', plugin: 'payments:read' },
  'ebarimt.receiptDays': { member: 'ebarimt.view', plugin: 'payments:read' },
  // A plugin that sends its own receipts (`taxReceipts: 'own'`) records them in core's register.
  'ebarimt.recordReceipt': { plugin: 'payments:write' },
  'ebarimt.sync': { member: 'payments.manage', plugin: 'payments:write' },
  'ebarimt.sendAgain': { member: 'payments.manage', plugin: 'payments:write' },
  'ebarimt.markIssued': { member: 'payments.manage', plugin: 'payments:write' },
  'ebarimt.setBuyer': { member: 'payments.manage', plugin: 'payments:write' },
  'ebarimt.findCompany': { member: 'any', plugin: 'payments:read' },
  'ebarimt.printTemplates': needs('integrations.manage'),
  'ebarimt.savePrintTemplate': needs('integrations.manage'),
  'ebarimt.resetPrintTemplate': needs('integrations.manage'),
  'ebarimt.previewPrint': needs('integrations.manage'),
  'ebarimt.printReceipt': { member: 'payments.manage', plugin: 'payments:read' },
  'ebarimt.emailReceipt': { member: 'payments.manage', plugin: 'payments:write' },
  'ebarimt.productRules': needs('integrations.manage'),
  'ebarimt.createProductRule': needs('integrations.manage'),
  'ebarimt.updateProductRule': needs('integrations.manage'),
  'ebarimt.removeProductRule': needs('integrations.manage'),
  // A plugin that sends its own receipts (`taxReceipts: 'own'`) puts the groups' lines together
  // as core's receipts do, so it reads them; changing them stays integrations.manage.
  'ebarimt.productGroups': { member: 'integrations.manage', plugin: 'payments:read' },
  'ebarimt.createProductGroup': needs('integrations.manage'),
  'ebarimt.updateProductGroup': needs('integrations.manage'),
  'ebarimt.removeProductGroup': needs('integrations.manage'),
  // A plugin taxes its sale's lines as it makes the sale, and keeps the answer.
  'ebarimt.taxInfo': { member: 'any', plugin: 'payments:read' },
  // The company's data at ITC: linking its eBarimt user is setting the integration up; reading a
  // day's purchases or sales is seeing its receipts, and a plugin (accounting) keeps them.
  'ebarimt.itcLink': { member: 'ebarimt.view', plugin: 'payments:read' },
  'ebarimt.saveItcLink': needs('integrations.manage'),
  'ebarimt.removeItcLink': needs('integrations.manage'),
  'ebarimt.itcPurchases': { member: 'ebarimt.view', plugin: 'payments:read' },
  'ebarimt.itcSales': { member: 'ebarimt.view', plugin: 'payments:read' },
} as const;
