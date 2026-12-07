import { useQuery } from '@apollo/client';
import { GET_INTEGRATION_KINDS } from '../graphql/queries/getIntegrations';
import { compactList } from '@/shared/utils/cursorList';

export const useUsedIntegrationTypes = () => {
  const { data, loading } = useQuery(GET_INTEGRATION_KINDS);

  return {
    integrationTypes: compactList(data?.integrationsGetUsedTypes),
    loading,
  };
};
