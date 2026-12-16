import { db } from '@erxes/core-db';
import {
  listPrintTemplates,
  previewPrint,
  printReceipt,
  resetPrintTemplate,
  savePrintTemplate,
} from '~/modules/ebarimt/printTemplates.service';
import { emailReceipt } from '~/modules/ebarimt/receiptEmail.service';
import { receiptDetail } from '~/modules/ebarimt/receiptDetail';
import { listReceipts, receiptDays } from '~/modules/ebarimt/receiptList';
import { markIssued, requestSync, sendAgain, setBuyer } from '~/modules/ebarimt/receipts.service';
import {
  createProductGroup,
  createProductRule,
  listProductGroups,
  listProductRules,
  removeProductGroup,
  removeProductRule,
  updateProductGroup,
  updateProductRule,
} from '~/modules/ebarimt/products.service';
import {
  listPurchases,
  purchaseLink,
  removePurchaseLink,
  requestPurchaseFetch,
  savePurchaseLink,
} from '~/modules/ebarimt/purchases.service';
import { recordReceipt } from '~/modules/ebarimt/recordReceipt.service';
import { taxInfo } from '~/modules/ebarimt/taxInfo.service';
import {
  configs,
  createConfig,
  lookUpCompany,
  removeConfig,
  testConnection,
  updateConfig,
} from '~/modules/ebarimt/settings.service';
import { scoped, unscoped } from '~/orpc';

export const ebarimtRouter = {
  configs: scoped.ebarimt.configs.handler(() => configs(db())),
  createConfig: scoped.ebarimt.createConfig.handler(({ input }) => createConfig(db(), input)),
  updateConfig: scoped.ebarimt.updateConfig.handler(({ input }) => updateConfig(db(), input)),
  removeConfig: scoped.ebarimt.removeConfig.handler(({ input }) => removeConfig(db(), input.id)),
  testConnection: unscoped.ebarimt.testConnection.handler(({ input }) =>
    testConnection(input.posApiUrl),
  ),
  receipt: scoped.ebarimt.receipt.handler(({ input }) => receiptDetail(db(), input.id)),
  receipts: scoped.ebarimt.receipts.handler(({ input }) => listReceipts(db(), input)),
  receiptDays: scoped.ebarimt.receiptDays.handler(({ input }) => receiptDays(db(), input)),
  recordReceipt: scoped.ebarimt.recordReceipt.handler(({ input }) => recordReceipt(db(), input)),
  sync: scoped.ebarimt.sync.handler(({ input }) => requestSync(db(), input.invoiceId)),
  sendAgain: scoped.ebarimt.sendAgain.handler(({ input }) => sendAgain(db(), input.id)),
  markIssued: scoped.ebarimt.markIssued.handler(({ input }) => markIssued(db(), input)),
  setBuyer: unscoped.ebarimt.setBuyer.handler(({ input }) => setBuyer(input)),
  findCompany: unscoped.ebarimt.findCompany.handler(({ input }) => lookUpCompany(input)),
  printTemplates: scoped.ebarimt.printTemplates.handler(() => listPrintTemplates(db())),
  savePrintTemplate: scoped.ebarimt.savePrintTemplate.handler(({ input }) =>
    savePrintTemplate(db(), input),
  ),
  resetPrintTemplate: scoped.ebarimt.resetPrintTemplate.handler(({ input }) =>
    resetPrintTemplate(db(), input.plugin),
  ),
  previewPrint: scoped.ebarimt.previewPrint.handler(({ input }) => previewPrint(db(), input)),
  printReceipt: scoped.ebarimt.printReceipt.handler(({ input }) => printReceipt(db(), input.id)),
  emailReceipt: scoped.ebarimt.emailReceipt.handler(({ input }) => emailReceipt(db(), input)),
  taxInfo: scoped.ebarimt.taxInfo.handler(({ input }) => taxInfo(db(), input)),
  productRules: scoped.ebarimt.productRules.handler(() => listProductRules(db())),
  createProductRule: scoped.ebarimt.createProductRule.handler(({ input }) =>
    createProductRule(db(), input),
  ),
  updateProductRule: scoped.ebarimt.updateProductRule.handler(({ input }) =>
    updateProductRule(db(), input.id, input.rule),
  ),
  removeProductRule: scoped.ebarimt.removeProductRule.handler(({ input }) =>
    removeProductRule(db(), input.id),
  ),
  productGroups: scoped.ebarimt.productGroups.handler(({ input }) =>
    listProductGroups(db(), input),
  ),
  createProductGroup: scoped.ebarimt.createProductGroup.handler(({ input }) =>
    createProductGroup(db(), input),
  ),
  updateProductGroup: scoped.ebarimt.updateProductGroup.handler(({ input }) =>
    updateProductGroup(db(), input.id, input.group),
  ),
  removeProductGroup: scoped.ebarimt.removeProductGroup.handler(({ input }) =>
    removeProductGroup(db(), input.id),
  ),
  purchaseLink: scoped.ebarimt.purchaseLink.handler(({ input }) => purchaseLink(db(), input)),
  savePurchaseLink: unscoped.ebarimt.savePurchaseLink.handler(({ input }) =>
    savePurchaseLink(input),
  ),
  removePurchaseLink: scoped.ebarimt.removePurchaseLink.handler(({ input }) =>
    removePurchaseLink(db(), input),
  ),
  fetchPurchases: scoped.ebarimt.fetchPurchases.handler(({ input }) =>
    requestPurchaseFetch(db(), input),
  ),
  purchases: scoped.ebarimt.purchases.handler(({ input }) => listPurchases(db(), input)),
};
