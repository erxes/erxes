import type { ReactComponentImplementation } from '@erxes/assistant-catalog/react';
import { assistantCatalog } from '@erxes/assistant-catalog';
import { AgentCard } from './components/agents';
import { Ask } from './components/ask';
import { Chart } from './components/Chart';
import { Connect } from './components/Connect';
import { ChoicePicker } from './components/choices';
import { Badge, Stat, Table } from './components/data';
import { FileDrop } from './components/files';
import {
  Button,
  CheckBox,
  DateTimeInput,
  MemberPicker,
  Slider,
  TextField,
} from './components/inputs';
import {
  Column,
  Divider,
  Icon,
  List,
  Modal,
  Row,
  SurfaceCard,
  SurfaceTabs,
  Text,
} from './components/layout';
import { Callout, Flow, Suggestions } from './components/notices';
import { Video } from './components/media';
import { Plan } from './components/plan';
import { RecordPicker } from './components/records';

const page = { open: (_path: string) => undefined as void };

export const openPagesWith = (open: (path: string) => void) => {
  page.open = open;
};

export const uiCatalog = assistantCatalog<ReactComponentImplementation>(
  [
    Text,
    Row,
    Column,
    List,
    SurfaceCard,
    SurfaceTabs,
    Divider,
    Icon,
    Modal,
    Button,
    TextField,
    CheckBox,
    ChoicePicker,
    DateTimeInput,
    Slider,
    Stat,
    Badge,
    Table,
    Chart,
    MemberPicker,
    RecordPicker,
    Callout,
    Flow,
    Suggestions,
    Connect,
    Ask,
    Plan,
    FileDrop,
    AgentCard,
    Video,
  ],
  (path) => page.open(path),
);
