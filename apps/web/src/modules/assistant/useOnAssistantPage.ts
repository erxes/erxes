import { useLocation } from 'react-router-dom';
import { paths } from '~/lib/paths';

export const useOnAssistantPage = () => useLocation().pathname === paths.assistant;
