import {
  CMS_ACCESS_POLICIES,
  CMS_DEFAULT_ACCESS_POLICY,
  ICMSMenuDocument,
  ICMSPageDocument,
  IContentCMSDocument,
  MENU_CONTENT_SOURCES,
  MENU_LINK_TYPES,
} from '@/cms/@types/cms';
import {
  attachmentSchema,
  customFieldSchema,
} from 'erxes-api-shared/core-modules';
import { mongooseStringRandomId } from 'erxes-api-shared/utils';
import mongoose, { Schema } from 'mongoose';

export const cmsSchema = new mongoose.Schema<IContentCMSDocument>(
  {
    name: { type: String, required: true },
    description: { type: String, required: true },
    clientPortalId: { type: String, required: true },
    content: { type: String, required: true },
    domain: { type: String, optional: true },
    publicUrl: { type: String, optional: true },
    metaTitle: { type: String, optional: true },
    metaDescription: { type: String, optional: true },
    metaKeywords: { type: [String], optional: true },
    metaImage: { type: attachmentSchema, optional: true },
    googleTrackingId: { type: String, optional: true },
    googleTagManagerId: { type: String, optional: true },
    customScripts: { type: [String], optional: true },
    defaultPostStatus: { type: String, optional: true },
    allowComments: { type: Boolean, optional: true },
    siteLogo: { type: attachmentSchema, optional: true },
    favicon: { type: attachmentSchema, optional: true },
    language: { type: String, optional: true },
    languages: { type: [String], optional: true },
    postUrlField: { type: String, optional: true, default: '_id' },
    postUrlPrefix: { type: String, optional: true, default: '/posts' },
    // The website's refresh address, called when a published post changes.
    revalidateUrl: { type: String, optional: true },
    // Sent to revalidateUrl as a Bearer token; never returned by the API.
    revalidateSecret: { type: String, optional: true },
    accessPolicy: {
      type: String,
      enum: CMS_ACCESS_POLICIES,
      optional: true,
      default: CMS_DEFAULT_ACCESS_POLICY,
    },
    assignedMemberIds: { type: [String], optional: true, default: [] },
  },
  { timestamps: true },
);

export const cmsMenuSchema = new mongoose.Schema<ICMSMenuDocument>(
  {
    _id: mongooseStringRandomId,
    clientPortalId: { type: String, required: true },
    webId: { type: String, optional: true },
    label: { type: String, required: true },
    contentType: { type: String, optional: true },
    contentTypeId: { type: String, optional: true },
    type: { type: String, enum: MENU_CONTENT_SOURCES, optional: true },
    linkType: { type: String, enum: MENU_LINK_TYPES },
    kind: { type: String, required: true },
    icon: { type: String },
    url: { type: String },
    parentId: { type: String },
    order: { type: Number, required: true },
    openInNewTab: { type: Boolean, default: false },
    target: { type: String, default: '_self' },
  },
  { timestamps: true },
);

// Public menu lists filter by site and kind, ordered by _id.
cmsMenuSchema.index({ clientPortalId: 1, kind: 1, _id: 1 });

export const cmsPageSchema = new mongoose.Schema<ICMSPageDocument>(
  {
    _id: mongooseStringRandomId,
    clientPortalId: { type: String, required: true },
    parentId: { type: String },
    name: { type: String, required: true },
    description: { type: String },
    content: { type: String },
    slug: { type: String, required: true },
    layout: { type: String, required: false },
    status: { type: String },
    createdUserId: { type: String, ref: 'User' },
    coverImage: { type: String },

    thumbnail: { type: attachmentSchema, label: 'Thumbnail' },
    pageImages: [{ type: attachmentSchema, label: 'Image Gallery' }],
    video: { type: attachmentSchema, label: 'Video' },
    audio: { type: attachmentSchema, label: 'Audio' },
    documents: [{ type: attachmentSchema, label: 'Documents' }],
    attachments: [{ type: attachmentSchema, label: 'Attachments' }],
    pdfAttachment: { type: Object, optional: true, label: 'PDF attachment' },
    videoUrl: { type: String, label: 'Video URL' },

    customFieldsData: { type: [customFieldSchema], optional: true },
    pageItems: [
      {
        _id: mongooseStringRandomId,
        name: { type: String },
        type: { type: String, required: true },
        content: { type: Schema.Types.Mixed },
        order: { type: Number, required: true },
        objectType: { type: String },
        objectId: { type: String },
        config: { type: Schema.Types.Mixed },
      },
    ],
  },
  { timestamps: true },
);

// Public page lists filter by site, ordered by _id.
cmsPageSchema.index({ clientPortalId: 1, _id: 1 });
