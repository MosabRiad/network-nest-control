export type Network = {
  id: number;
  name: string;
  owner: string;
  initials: string;
  email: string;
  subscribers: number;
  plan: string;
  status: string;
  date: string;
  color: string;
};
export const networks: Network[] = [
  {
    id: 1,
    name: "شبكة الأفق",
    owner: "أحمد الخطيب",
    initials: "أ خ",
    email: "ahmad@example.com",
    subscribers: 1248,
    plan: "احترافية",
    status: "نشطة",
    date: "28 ديسمبر 2026",
    color: "violet",
  },
  {
    id: 2,
    name: "فايبر نت",
    owner: "محمد النجار",
    initials: "م ن",
    email: "mohammad@example.com",
    subscribers: 856,
    plan: "أعمال",
    status: "نشطة",
    date: "02 يناير 2027",
    color: "blue",
  },
  {
    id: 3,
    name: "شبكة المدار",
    owner: "عمر حسن",
    initials: "ع ح",
    email: "omar@example.com",
    subscribers: 432,
    plan: "أساسية",
    status: "نشطة",
    date: "25 ديسمبر 2026",
    color: "teal",
  },
  {
    id: 4,
    name: "سكاي لينك",
    owner: "خالد محمود",
    initials: "خ م",
    email: "khaled@example.com",
    subscribers: 2156,
    plan: "أعمال",
    status: "نشطة",
    date: "08 يناير 2027",
    color: "orange",
  },
  {
    id: 5,
    name: "شبكة النور",
    owner: "رامي يوسف",
    initials: "ر ي",
    email: "rami@example.com",
    subscribers: 328,
    plan: "أساسية",
    status: "تنتهي قريباً",
    date: "24 ديسمبر 2026",
    color: "pink",
  },
  {
    id: 6,
    name: "كونكت بلس",
    owner: "سامر علي",
    initials: "س ع",
    email: "samer@example.com",
    subscribers: 680,
    plan: "احترافية",
    status: "موقوفة",
    date: "18 ديسمبر 2026",
    color: "blue",
  },
];
export const subscribers = [
  {
    name: "محمود أحمد",
    username: "mahmoud.ah",
    ip: "10.0.1.24",
    plan: "50 Mbps",
    status: "متصل",
    usage: "24.8 GB",
    expiry: "28 ديسمبر 2026",
  },
  {
    name: "يوسف خالد",
    username: "yousef.kh",
    ip: "10.0.1.38",
    plan: "100 Mbps",
    status: "متصل",
    usage: "62.1 GB",
    expiry: "02 يناير 2027",
  },
  {
    name: "سارة محمد",
    username: "sara.mo",
    ip: "10.0.1.42",
    plan: "50 Mbps",
    status: "غير متصل",
    usage: "18.4 GB",
    expiry: "26 ديسمبر 2026",
  },
  {
    name: "علي إبراهيم",
    username: "ali.ib",
    ip: "10.0.1.56",
    plan: "25 Mbps",
    status: "متصل",
    usage: "12.7 GB",
    expiry: "30 ديسمبر 2026",
  },
  {
    name: "نور حسن",
    username: "noor.ha",
    ip: "10.0.1.62",
    plan: "100 Mbps",
    status: "منتهي",
    usage: "45.2 GB",
    expiry: "20 ديسمبر 2026",
  },
];
