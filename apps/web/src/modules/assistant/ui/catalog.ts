import type { ReactComponentImplementation } from '@erxes/assistant-catalog/react';
import { assistantCatalog } from '@erxes/assistant-catalog';
import { AgentCard } from './components/agents';
import { Ask } from './components/ask';
import { Chart } from './components/Chart';
import { Connect } from './components/Connect';
import { ChoicePicker } from './components/choices';
import { Badge, Stat, Table } from './components/data';
import { FileDrop } from './components/files';
import { Plan } from './components/plan';
import { Button, CheckBox, DateTimeInput, MemberPicker, TextField } from './components/inputs';
import { Column, Divider, List, Row, SurfaceCard, SurfaceTabs, Text } from './components/layout';
import { Callout, Flow, Suggestions } from './components/notices';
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
    Button,
    TextField,
    CheckBox,
    ChoicePicker,
    DateTimeInput,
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
  ],
  (path) => page.open(path),
);
