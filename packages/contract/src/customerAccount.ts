import { z } from 'zod';
import { EMAIL_IMAGE_TYPES } from '@erxes/core-db/emailEnums';
import { Id, listOf } from './common';
import { DataExtensionValuesInput } from './dataExtensionValues';
import { ERRORS } from './errors';
import { CustomerPoints } from './loyalty';
import {
  addressWith,
  PhoneMethod,
  Code,
  CodeSent,
  customerBase as base,
  CustomerLogin,
  CustomerProfile,
  CustomerProfileFields,
  CustomerSession,
} from './customerAuthShapes';

/** The largest picture a customer uploads. */
export const CUSTOMER_PICTURE_MAX_MB = 10;

const { FILE_TOO_LARGE, FILE_TYPE_NOT_ALLOWED } = ERRORS;

/**
 * The signed-in customer (`Authorization: Bearer` with a customer access token), with the token of
 * the portal they signed in to (`X-Portal-Token`).
 */
export const customerAccountContract = {
  me: base
    .route({
      method: 'GET',
      path: '/portal/me',
      summary: 'Get my customer profile',
      description: "The signed-in customer's profile",
    })
    .output(CustomerProfile),
  update: base
    .route({
      method: 'PATCH',
      path: '/portal/me',
      summary: 'Change my customer profile',
      description:
        'Change name, picture, birth date or the fields customers fill in (`null` clears one). 400 INVALID_FIELD',
    })
    .input(CustomerProfileFields.extend({ values: DataExtensionValuesInput.optional() }))
    .output(CustomerProfile),
  setPicture: base
    .errors({ FILE_TOO_LARGE, FILE_TYPE_NOT_ALLOWED })
    .route({
      method: 'POST',
      path: '/portal/me/picture',
      summary: 'Upload my picture',
      description:
        "Upload the customer's picture as `multipart/form-data` with a `file` field: PNG, JPEG, GIF or WebP, up to 10 MB. It replaces the one before; `PATCH /portal/me` with `avatarUrl: null` clears it. The profile's `avatarUrl` opens with no sign-in. 400 FILE_TOO_LARGE / FILE_TYPE_NOT_ALLOWED",
    })
    .input(z.object({ file: z.file().mime([...EMAIL_IMAGE_TYPES]) }))
    .output(CustomerProfile),
  points: base
    .route({
      method: 'GET',
      path: '/portal/me/points',
      summary: 'Get my loyalty points',
      description:
        "The signed-in customer's points in each live loyalty programme, zeros where they have none, with the programme's name, what a point is worth and the tier's name",
    })
    .output(listOf(CustomerPoints)),
  logins: base
    .route({
      method: 'GET',
      path: '/portal/me/logins',
      summary: 'List my sign-in addresses',
      description: 'Addresses and Google, Apple or Facebook accounts I sign in with',
    })
    .output(listOf(CustomerLogin)),
  addLogin: base
    .route({
      method: 'POST',
      path: '/portal/me/logins',
      successStatus: 202,
      summary: 'Add a sign-in address',
      description:
        'Send a code to a new address to sign in to this portal with (or, with `reply`, have the customer text it); the same answer when the address is taken. 400 SIGN_IN_UNAVAILABLE, 429 TOO_MANY_CODES',
    })
    .input(addressWith({ method: PhoneMethod.optional() }))
    .output(CodeSent),
  confirmLogin: base
    .route({
      method: 'POST',
      path: '/portal/me/logins/confirm',
      successStatus: 201,
      summary: 'Confirm a sign-in address',
      description:
        'Add the address with its code. 400 INVALID_CODE, 409 TAKEN, 409 CODE_PENDING (not texted yet)',
    })
    .input(addressWith({ code: Code }))
    .output(CustomerLogin),
  removeLogin: base
    .route({
      method: 'DELETE',
      path: '/portal/me/logins/{id}',
      summary: 'Remove a sign-in address',
      description: 'Stop signing in with an address or account. 409 LAST_LOGIN',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  sessions: base
    .route({
      method: 'GET',
      path: '/portal/me/sessions',
      summary: 'List my sessions',
      description: 'Where I am signed in',
    })
    .output(listOf(CustomerSession)),
  revokeSession: base
    .route({
      method: 'DELETE',
      path: '/portal/me/sessions/{id}',
      summary: 'Sign out a device',
      description: 'Sign out one device or browser',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
  signOutEverywhere: base
    .route({
      method: 'POST',
      path: '/portal/me/sign-out-everywhere',
      summary: 'Sign out everywhere',
      description: 'Sign out of this portal everywhere (access tokens end within 15 minutes)',
    })
    .output(z.object({ ok: z.literal(true) })),
  remove: base
    .route({
      method: 'DELETE',
      path: '/portal/me',
      summary: 'Delete my account',
      description:
        "Delete my account on this portal, as app stores require: its logins, password and sessions go, and every device is signed out at once. The customer record the organisation keeps, with orders and history, stays; accounts on the organisation's other portals carry on, and I may sign up again",
    })
    .output(z.object({ ok: z.literal(true) })),
};
