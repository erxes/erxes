import { Form } from 'erxes-ui';
import { useForm } from 'react-hook-form';

export const CustomerForm = () => {
  const form = useForm({ defaultValues: { firstName: '' } });

  return (
    <Form {...form}>
      <input aria-label="First name" {...form.register('firstName')} />
    </Form>
  );
};
