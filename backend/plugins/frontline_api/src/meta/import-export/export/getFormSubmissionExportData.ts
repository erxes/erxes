import {
  GetExportData,
  IImportExportContext,
} from 'erxes-api-shared/core-modules';
import type { PipelineStage } from 'mongoose';
import { IModels } from '~/connectionResolvers';
import { buildFormSubmissionExportRow } from './buildFormSubmissionExportRow';

export async function getFormSubmissionExportData(
  data: GetExportData,
  { models }: IImportExportContext<IModels>,
): Promise<Record<string, any>[]> {
  const { cursor, limit, filters, ids, selectedFields } = data;

  if (!models) {
    throw new Error('Models not available in context');
  }

  const match: Record<string, any> = {};

  if (filters?.formId) match.formId = filters.formId;
  if (filters?.customerId) match.customerId = filters.customerId;
  if (ids?.length) match.groupId = { $in: ids };

  const page: PipelineStage[] = [];
  if (cursor && ids?.length) {
    page.push({ $skip: Number.parseInt(cursor, 10) || 0 });
  } else if (cursor) {
    const last = await models.FormSubmissions.findOne({
      ...match,
      groupId: cursor,
    })
      .sort({ submittedAt: 1 })
      .select('submittedAt')
      .lean();
    if (!last) {
      throw new Error(
        'A response was removed while the export was running. Start the export again.',
      );
    }
    const lastSortAt = last.submittedAt ?? new Date(0);
    page.push({
      $match: {
        $or: [
          { sortAt: { $lt: lastSortAt } },
          { sortAt: lastSortAt, _id: { $lt: cursor } },
        ],
      },
    });
  }

  // Fetch form fields to build per-field columns (same fields used in headers)
  const formFields = filters?.formId
    ? await models.Fields.find({ contentTypeId: filters.formId })
        .sort({ order: 1 })
        .lean()
    : [];

  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $group: {
        _id: '$groupId',
        customerId: { $first: '$customerId' },
        contentTypeId: { $first: '$contentTypeId' },
        submittedAt: { $min: '$submittedAt' },
        formId: { $first: '$formId' },
        submissions: {
          $push: {
            formFieldId: '$formFieldId',
            value: '$value',
          },
        },
      },
    },
    { $set: { sortAt: { $ifNull: ['$submittedAt', new Date(0)] } } },
    { $sort: { sortAt: -1, _id: -1 } },
    ...page,
    { $limit: limit },
  ];

  const results = await models.FormSubmissions.aggregate(pipeline);

  return results.map((row) =>
    buildFormSubmissionExportRow(row, formFields, selectedFields ?? []),
  );
}
