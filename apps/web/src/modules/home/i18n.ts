import { i18n } from '~/i18n';

/**
 * Strings for the home dashboard widgets. The rest of home uses
 * `common:home.*` keys.
 */
export const HOME_NS = 'core-home';

const en = {
  assistant: 'Ask assistant',
  dashboard: 'Dashboard',
  chats: 'All chats',
  recent: 'Recent chats',
  suggestions: 'Suggested prompts',
  starters: {
    customers: {
      label: 'New customers',
      prompt: 'Which customers joined this week? Group them by company.',
    },
    companies: {
      label: 'Latest companies',
      prompt: 'Show the five most recently added companies and their contacts.',
    },
    team: { label: 'Meet the team', prompt: 'Who is on our team and what does each person do?' },
    kickoff: {
      label: 'Project kickoff',
      prompt: 'Plan a project kickoff with goals, owners and a first milestone.',
    },
    onboard: {
      label: 'Onboarding',
      prompt: 'Plan the first week for a new customer, from welcome to first check-in.',
    },
    week: {
      label: 'Weekly priorities',
      prompt: 'Help me plan my week. Ask about my deadlines and priorities first.',
    },
    email: {
      label: 'Follow-up email',
      prompt:
        'Draft a short follow-up email after a customer call. Ask me for the meeting notes first.',
    },
    update: {
      label: 'Team update',
      prompt: 'Turn my notes into a team update covering progress, blockers and next steps.',
    },
    agenda: {
      label: 'Meeting agenda',
      prompt: 'Draft a 30-minute meeting agenda with time for decisions and next steps.',
    },
  },
  mode: 'Message type',
  ask: 'Ask',
  plan: 'Plan',
  draft: 'Draft',
  'plan-hint': 'What would you like to plan?',
  'draft-hint': 'What are you writing, and who is it for?',
  'plan-prefix': 'Make a step-by-step plan without making changes.',
  'draft-prefix': 'Write a draft for review without sending or publishing it.',
  'group-contacts': 'Contacts',
  'group-reports': 'Reports',
  'view-all': 'View all',
  unnamed: 'Unnamed',
  'ai-employee': 'AI employee',
  widgets: {
    'contacts-overview': 'Contacts at a glance',
    'contacts-overview-description':
      'How many customers, leads, companies and team members you have.',
    'recent-customers': 'Latest customers',
    'recent-customers-description': 'The customers added most recently.',
    'recent-companies': 'Latest companies',
    'recent-companies-description': 'The companies added most recently.',
    'team-members': 'Your team',
    'team-members-description': 'Everyone in your organization and their role.',
    'lead-summary': 'Lead numbers',
    'lead-summary-description':
      'New leads, conversions, conversion rate and time to convert in the last 30 days.',
    'lead-funnel': 'Lead stages',
    'lead-funnel-description': 'Leads in each stage, how many reached it, and how long they stay.',
    'lead-sources': 'Lead sources',
    'lead-sources-description':
      'Where the last 30 days’ leads came from and how many became customers.',
    'lead-reasons': 'Why leads were lost',
    'lead-reasons-description': 'The most common reasons leads were disqualified.',
  },
  kpi: {
    customers: 'Customers',
    leads: 'Leads',
    companies: 'Companies',
    'team-members': 'Team members',
    'ai-employees': 'AI employees',
  },
  empty: {
    customers: 'No customers yet — add one in Contacts and it will show up here.',
    companies: 'No companies yet — add one in Contacts and it will show up here.',
    team: 'Only you so far. Invite your team from Settings.',
  },
  error: 'This could not be loaded.',
  status: { invited: 'Invited', disabled: 'Disabled' },
};

const mn: typeof en = {
  assistant: 'Туслахаас асуух',
  dashboard: 'Хяналтын самбар',
  chats: 'Бүх чат',
  recent: 'Сүүлийн чатууд',
  suggestions: 'Санал болгох хүсэлтүүд',
  starters: {
    customers: {
      label: 'Шинэ хэрэглэгчид',
      prompt: 'Энэ долоо хоногт нэмэгдсэн хэрэглэгчдийг компаниар нь бүлэглэж харуул.',
    },
    companies: {
      label: 'Шинэ компаниуд',
      prompt: 'Сүүлд нэмэгдсэн таван компани болон холбоо барих хүмүүсийг харуул.',
    },
    team: { label: 'Манай баг', prompt: 'Манай багт хэн хэн ямар үүрэгтэй ажилладаг вэ?' },
    kickoff: {
      label: 'Төсөл эхлүүлэх',
      prompt:
        'Төслийн зорилго, хариуцах эзэн, эхний үе шатыг тодорхойлж нээлтийн уулзалтыг төлөвлө.',
    },
    onboard: {
      label: 'Шинэ харилцагч',
      prompt: 'Шинэ харилцагчийг угтахаас эхлээд эхний уулзалт хүртэлх долоо хоногийг төлөвлө.',
    },
    week: {
      label: 'Долоо хоног',
      prompt: 'Долоо хоногоо төлөвлөхөд туслаач. Эхлээд ажлын хугацаа, чухал ажлуудыг асуугаарай.',
    },
    email: {
      label: 'Хариу имэйл',
      prompt:
        'Харилцагчтай ярьсны дараа илгээх товч имэйл бич. Эхлээд уулзалтын тэмдэглэлийг асуугаарай.',
    },
    update: {
      label: 'Багийн мэдээ',
      prompt: 'Тэмдэглэлээс минь ажлын явц, саад, дараагийн алхмуудыг багтаасан багийн мэдээ бэлд.',
    },
    agenda: {
      label: 'Хурлын хөтөлбөр',
      prompt: 'Шийдвэр гаргах, дараагийн алхмуудыг ярилцах цагтай 30 минутын хурлын хөтөлбөр бэлд.',
    },
  },
  mode: 'Мессежийн төрөл',
  ask: 'Асуух',
  plan: 'Төлөвлөх',
  draft: 'Ноорог',
  'plan-hint': 'Юу төлөвлөх вэ?',
  'draft-hint': 'Хэнд зориулж юу бичих вэ?',
  'plan-prefix': 'Өөрчлөлт хийхгүйгээр алхам бүрийг төлөвлө.',
  'draft-prefix': 'Илгээх эсвэл нийтлэхгүйгээр хянах ноорог бич.',
  'group-contacts': 'Харилцагчид',
  'group-reports': 'Тайлан',
  'view-all': 'Бүгдийг харах',
  unnamed: 'Нэргүй',
  'ai-employee': 'AI ажилтан',
  widgets: {
    'contacts-overview': 'Харилцагчдын тойм',
    'contacts-overview-description': 'Харилцагч, lead, компани, багийн гишүүдийн тоо.',
    'recent-customers': 'Сүүлд нэмэгдсэн харилцагчид',
    'recent-customers-description': 'Хамгийн сүүлд нэмэгдсэн харилцагчид.',
    'recent-companies': 'Сүүлд нэмэгдсэн компаниуд',
    'recent-companies-description': 'Хамгийн сүүлд нэмэгдсэн компаниуд.',
    'team-members': 'Таны баг',
    'team-members-description': 'Байгууллагын бүх гишүүд, тэдний үүрэг.',
    'lead-summary': 'Lead-ийн тоо',
    'lead-summary-description': 'Сүүлийн 30 хоногийн шинэ lead, хөрвөлт, хөрвөлтийн хувь, хугацаа.',
    'lead-funnel': 'Lead-ийн үе шат',
    'lead-funnel-description': 'Үе шат бүрт байгаа lead, хүрсэн тоо, хэр удаж байгаа.',
    'lead-sources': 'Lead-ийн эх сурвалж',
    'lead-sources-description': 'Сүүлийн 30 хоногийн lead хаанаас ирсэн, хэд нь харилцагч болсон.',
    'lead-reasons': 'Lead алдсан шалтгаан',
    'lead-reasons-description': 'Lead-ийг хасах хамгийн түгээмэл шалтгаанууд.',
  },
  kpi: {
    customers: 'Харилцагч',
    leads: 'Lead',
    companies: 'Компани',
    'team-members': 'Багийн гишүүд',
    'ai-employees': 'AI ажилтнууд',
  },
  empty: {
    customers: 'Одоогоор харилцагч алга — Харилцагчид хэсэгт нэмбэл энд харагдана.',
    companies: 'Одоогоор компани алга — Харилцагчид хэсэгт нэмбэл энд харагдана.',
    team: 'Одоогоор зөвхөн та байна. Тохиргооноос багаа урина уу.',
  },
  error: 'Ачаалж чадсангүй.',
  status: { invited: 'Уригдсан', disabled: 'Идэвхгүй' },
};

i18n.addResourceBundle('en', HOME_NS, en, true, false);

i18n.addResourceBundle('mn', HOME_NS, mn, true, false);
