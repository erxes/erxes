import { PAYMENTS } from '~/constants';
import { IContext } from '~/connectionResolvers';
import { QPayQuickQrAPI } from '~/apis/qpayQuickqr/api';
import { Resolver } from 'erxes-api-shared/core-types';

interface IParam {
  searchValue?: string;
  kind?: string;
  status?: string;
}

const generateFilterQuery = (params: IParam) => {
  const query: any = {};
  const { searchValue, kind, status } = params;

  if (kind) {
    query.kind = kind;
  }

  if (status) {
    query.status = status;
  }

  if (searchValue) {
    const regex = new RegExp(`.*${searchValue}.*`, 'i');
    query.name = regex;
  }

  return query;
};

// Shop credentials that stay server-side: the client portal token used by
// cpPayments is sent from the portal's browser, so treat its answers as public
// (tokiApiKey is no longer used, but may still be saved in a config)
const CLIENT_PORTAL_HIDDEN_CONFIG = ['tokiApiKey', 'tokiPassword'];

const withoutHiddenConfig = <T extends { config?: Record<string, unknown> }>(
  payment: T,
): T => {
  if (!payment.config) {
    return payment;
  }

  const config = { ...payment.config };

  for (const key of CLIENT_PORTAL_HIDDEN_CONFIG) {
    delete config[key];
  }

  return { ...payment, config };
};

const queries: Record<string, Resolver> = {
  payments(_root, args, { models }: IContext) {
    const filter: any = {};

    if (args.status) {
      filter.status = args.status;
    }

    if (args.kind) {
      filter.kind = args.kind;
    }

    return models.PaymentMethods.find(filter).sort({ type: 1 }).lean();
  },

  async cpPayments(_root, args, { models }: IContext) {
    const filter: any = {};

    if (args.status) {
      filter.status = args.status;
    }

    if (args.kind) {
      filter.kind = args.kind;
    }

    const payments = await models.PaymentMethods.find(filter)
      .sort({ type: 1 })
      .lean();

    return payments.map(withoutHiddenConfig);
  },

  async paymentsTotalCount(
    _root,
    args: {
      kind: string;
      status: string;
      searchValue: string;
    },
    { models }: IContext,
  ) {
    const counts = {
      total: 0,
      byKind: {},
      byStatus: { active: 0, inactive: 0 },
    };

    const qry = {
      ...(await generateFilterQuery(args)),
    };

    const count = (query) => models.PaymentMethods.find(query).countDocuments();

    const byKind = await Promise.all(
      PAYMENTS.ALL.map((kind) => count({ kind, ...qry })),
    );

    PAYMENTS.ALL.forEach((kind, i) => {
      counts.byKind[kind] = !args.kind || args.kind === kind ? byKind[i] : 0;
    });

    counts.byStatus.active = await count({ status: 'active', ...qry });
    counts.byStatus.inactive = await count({ status: 'inactive', ...qry });

    if (args.status) {
      if (args.status === 'active') {
        counts.byStatus.inactive = 0;
      } else {
        counts.byStatus.active = 0;
      }
    }

    counts.total = await count(qry);

    return counts;
  },

  async qpayGetMerchant(_root, args, { models }: IContext) {
    // const api = new QPayQuickQrAPI({
    //   username: process.env.QUICK_QR_USERNAME || '',
    //   password: process.env.QUICK_QR_PASSWORD || ''
    // });
    // return api.get(args._id);
  },

  async qpayGetDistricts(_root, args) {
    const api = new QPayQuickQrAPI({
      username: process.env.QUICK_QR_USERNAME || '',
      password: process.env.QUICK_QR_PASSWORD || '',
    });

    const districts = await api.getDistricts(args.cityCode);

    return Array.isArray(districts) ? districts : [];
  },
};

export default queries;

queries.cpPayments.wrapperConfig = {
  forClientPortal: true,
};
