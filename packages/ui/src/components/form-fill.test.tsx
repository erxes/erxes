// @vitest-environment happy-dom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { FormProvider, useForm } from 'react-hook-form';
import { expect, it } from 'vite-plus/test';
import { mountedForms, useFillableForm } from './form-fill';

const Register = () => {
  useFillableForm();

  return null;
};

const Form = ({ name }: { name: string }) => {
  const form = useForm<Record<string, string>>({ defaultValues: { name } });

  return (
    <FormProvider {...form}>
      <Register />
    </FormProvider>
  );
};

const named = (name: string) => ({ formState: { defaultValues: { name } } });

it('offers the latest form first and drops each form when it unmounts', () => {
  const outer = createRoot(document.createElement('div'));
  const dialog = createRoot(document.createElement('div'));

  try {
    act(() => outer.render(createElement(Form, { name: 'outer' })));
    act(() => dialog.render(createElement(Form, { name: 'dialog' })));
    expect(mountedForms()).toMatchObject([named('dialog'), named('outer')]);
    act(() => dialog.render(null));
    expect(mountedForms()).toMatchObject([named('outer')]);
  } finally {
    act(() => dialog.unmount());
    act(() => outer.unmount());
  }

  expect(mountedForms()).toEqual([]);
});
