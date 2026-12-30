import jsPDF from 'jspdf';
import type { Language } from '../types/garage';

export type GuideCategoryId = 'all' | 'basics' | 'daily' | 'settings' | 'tips';

export interface GuideItem {
  id: string;
  title: string;
  desc: string;
  steps?: string[];
  badge?: string;
}

export interface GuideSection {
  id: string;
  category: Exclude<GuideCategoryId, 'all'>;
  title: string;
  subtitle: string;
  items: GuideItem[];
}

export interface UserGuideContent {
  heroTitle: string;
  heroSubtitle: string;
  versionLabel: string;
  downloadPdfLabel: string;
  generatingPdfLabel: string;
  searchPlaceholder: string;
  noResultsText: string;
  expandAllLabel: string;
  collapseAllLabel: string;
  openSettingsLabel: string;
  categories: { id: GuideCategoryId; label: string }[];
  quickChecklistTitle: string;
  quickChecklist: string[];
  sections: GuideSection[];
}

const GUIDE_HI: UserGuideContent = {
  heroTitle: 'उपयोगकर्ता मार्गदर्शिका (User Guide)',
  heroSubtitle: 'GK Auto Ledger को आसानी से चलाने, बिल बनाने और सभी सेटिंग्स का सही उपयोग करने की सरल गाइड।',
  versionLabel: 'संस्करण v2.4.0',
  downloadPdfLabel: 'PDF डाउनलोड करें',
  generatingPdfLabel: 'PDF बन रहा है...',
  searchPlaceholder: 'किसी भी फीचर या सेटिंग को खोजें...',
  noResultsText: 'इस खोज के लिए कोई जानकारी नहीं मिली। दूसरा शब्द लिखकर देखें।',
  expandAllLabel: 'सब खोलें',
  collapseAllLabel: 'सब बंद करें',
  openSettingsLabel: 'सेटिंग्स खोलें',
  categories: [
    { id: 'all', label: 'सभी' },
    { id: 'basics', label: 'शुरुआत' },
    { id: 'daily', label: 'रोज़ के काम' },
    { id: 'settings', label: 'सेटिंग्स गाइड' },
    { id: 'tips', label: 'सुरक्षा टिप्स' },
  ],
  quickChecklistTitle: 'नए Admin के लिए 5 ज़रूरी शुरुआती कदम',
  quickChecklist: [
    'Settings → Garage & Billing में गैराज का नाम, मोबाइल नंबर, पता, Invoice Prefix और बिल नंबर सेट करें।',
    'Settings → Security में अपना ईमेल वेरिफाई करें और Admin PIN बनाएं।',
    'Settings → Payment Locker में PIN सेट करें और अपनी ज़रूरत अनुसार लॉकर ON करें।',
    'Settings → Staff & Permissions से Join Code शेयर करके स्टाफ जोड़ें और हर स्टाफ के अधिकार तय करें।',
    'Settings → Backup & Data में Google Drive जोड़कर अपना पहला बैकअप सेव करें।',
  ],
  sections: [
    {
      id: 'getting-started',
      category: 'basics',
      title: '1. लॉगिन और खाता शुरुआत',
      subtitle: 'अकाउंट कैसे शुरू करें और अलग-अलग भूमिकाओं (Roles) का उपयोग समझें।',
      items: [
        {
          id: 'login-methods',
          title: 'Google Sign-In और Email + Password',
          desc: 'आप अपने Google खाते या Email और Password में से किसी भी तरीके से लॉगिन कर सकते हैं। नया अकाउंट बनाते समय अपना चालू Email पता डालें ताकि वेरिफिकेशन और PIN रीसेट की सुविधा आसानी से उपयोग हो सके।',
        },
        {
          id: 'roles-overview',
          title: 'Admin, Manager और Staff भूमिकाएं',
          desc: 'गैराज की टीम के लिए अलग-अलग भूमिकाएं उपलब्ध हैं:',
          steps: [
            'Admin: गैराज का मालिक — सभी सेटिंग्स, बिलिंग, स्टाफ, बैकअप और पेमेंट लॉकर को नियंत्रित करता है।',
            'Manager: रोज़ाना की एंट्री, पेमेंट और रिपोर्ट देख व संभाल सकता है — मुख्य सुरक्षा सेटिंग्स Admin के पास सुरक्षित रहती हैं।',
            'Staff / Employee: Admin की मंज़ूरी के बाद केवल वही पेज और बटन उपयोग कर सकता है जिनकी अनुमति Admin ने दी हो।',
          ],
        },
        {
          id: 'join-code',
          title: 'Join Code से स्टाफ कैसे जोड़ें',
          desc: 'Admin Settings → Staff & Permissions से Join Code कॉपी करके स्टाफ को दें। स्टाफ साइन-अप के समय वह कोड डालकर जुड़ने का अनुरोध भेजता है, जिसे Admin एक टैप में मंज़ूर या मना कर सकता है।',
        },
      ],
    },
    {
      id: 'daily-operations',
      category: 'daily',
      title: '2. रोज़ के काम (मुख्य मेनू)',
      subtitle: 'गैराज के रोज़ाना के काम सरल और व्यवस्थित तरीके से करें।',
      items: [
        {
          id: 'dashboard',
          title: 'डैशबोर्ड (Dashboard)',
          desc: 'एक ही स्क्रीन पर आज की एंट्री, कुल गाड़ियां, वर्कशॉप में खड़ी गाड़ियां, इस महीने डिलीवर गाड़ियां, Service Reminders, Payment Locker और तीन क्विक बटन (Dues Payment · General A/C · Dealer A/C) दिखाई देते हैं।',
        },
        {
          id: 'vehicle-entry',
          title: 'गाड़ी एंट्री (Entry)',
          desc: 'नई गाड़ी की पूरी जानकारी, काम का विवरण, पार्ट्स, पेमेंट और फोटो एक जगह सेव करें।',
          steps: [
            'गाड़ी नंबर, ग्राहक का नाम, मोबाइल नंबर, काम, पार्ट्स और पेमेंट की जानकारी भरकर सेव करें।',
            'पहले से मौजूद गाड़ी या ग्राहक की जानकारी दोबारा आने पर उसे जल्दी से भरा जा सकता है।',
            'हर बार मीटर रीडिंग (KM) ज़रूर दर्ज करें ताकि सर्विस रिमाइंडर सही समय पर दिखाई दे।',
            'काम पूरा होने पर Delivery Date चुनकर सेव करें — गाड़ी "Delivered" सूची में दिखने लगेगी।',
          ],
        },
        {
          id: 'search',
          title: 'खोज (Search)',
          desc: 'गाड़ी नंबर, मालिक का नाम, मोबाइल नंबर, बिल नंबर या डीलर का नाम लिखकर तुरंत उससे जुड़े रिकॉर्ड देखें।',
        },
        {
          id: 'dues-payment',
          title: 'बकाया भुगतान (Dues Payment / Udhari)',
          desc: 'जिन ग्राहकों पर बिल बकाया है, उनसे Cash, UPI, Bank या Other मोड में पेमेंट जमा करें। गलत एंट्री होने पर अधिकृत उपयोगकर्ता पेमेंट को वापस (Reverse) भी कर सकता है।',
        },
        {
          id: 'general-ac',
          title: 'जनरल ग्राहक खाता (General A/C)',
          desc: 'जिन नियमित ग्राहकों की एक से अधिक गाड़ियां आपके गैराज में आती हैं, उनका पूरा हिसाब-किताब और बकाया एक साथ यहां देख सकते हैं।',
        },
        {
          id: 'dealer-ac',
          title: 'डीलर खाता (Dealer A/C / Car Bazar)',
          desc: 'डीलरों और कार बाजार खातों की गाड़ियां, कुल बिल, जमा राशि, बकाया बैलेंस और Excel स्टेटमेंट एक ही जगह मैनेज करें।',
        },
        {
          id: 'service-reminders',
          title: 'सर्विस रिमाइंडर (Service Reminders)',
          desc: 'ग्राहकों की अगली सर्विस समय पर याद रखने और संपर्क करने की सुविधा:',
          steps: [
            'गाड़ी की एंट्री में दी गई मीटर रीडिंग और सर्विस जानकारी के आधार पर ऐप आने वाली सर्विस की तारीख दिखाता है।',
            'आगामी, नज़दीकी और लंबित सर्विस रिमाइंडर अलग-अलग आसानी से देखे जा सकते हैं।',
            'एक टैप में ग्राहक को WhatsApp पर सर्विस रिमाइंडर संदेश भेजा जा सकता है।',
          ],
        },
        {
          id: 'reports-parts-bin',
          title: 'रिपोर्ट्स, पार्ट्स, फोन बुक और रीसायकल बिन',
          desc: 'मासिक/वार्षिक PDF और Excel रिपोर्ट डाउनलोड करें, स्पेयर पार्ट्स की सूची संभालें, ग्राहकों से सीधे Phone Book से संपर्क करें, और डिलीट की गई एंट्री को Recycle Bin से वापस लाएं।',
        },
      ],
    },
    {
      id: 'settings-guide',
      category: 'settings',
      title: '3. सेटिंग्स — पूरी जानकारी (Settings Guide)',
      subtitle: 'Menu → Settings के अंदर हर विकल्प का उपयोग।',
      items: [
        {
          id: 'setting-profile',
          title: '1. प्रोफ़ाइल सेटिंग (Profile Setting)',
          badge: 'सभी उपयोगकर्ता',
          desc: 'अपनी व्यक्तिगत प्रोफ़ाइल और खाता संभालें।',
          steps: [
            'Admin ID और सब्सक्रिप्शन/ट्रायल की स्थिति देखें।',
            'अपना नाम, मोबाइल नंबर और प्रोफ़ाइल फोटो अपडेट करें।',
            'रजिस्टर्ड ईमेल देखें, पासवर्ड बदलें और अपनी पसंद की सेटिंग्स सेव करें।',
            'काम खत्म होने पर यहीं से Logout (Sign Out) करें।',
          ],
        },
        {
          id: 'setting-general',
          title: '2. जनरल सेटिंग (General Settings)',
          badge: 'सभी उपयोगकर्ता',
          desc: 'ऐप की भाषा और लुक अपनी पसंद अनुसार बदलें।',
          steps: [
            'भाषा (Language): ऐप को हिंदी या English में बदलें।',
            'थीम मोड (Theme): Light या Dark मोड चुनें।',
            'वॉलपेपर और ओवरले: बैकग्राउंड और उसकी डार्कनेस सेट करें।',
            'बदलाव करने के बाद Save बटन दबाना न भूलें।',
          ],
        },
        {
          id: 'setting-garage',
          title: '3. गैराज और बिलिंग सेटिंग (Garage & Billing)',
          badge: 'केवल Admin',
          desc: 'आपके हर बिल और PDF इनवॉइस पर दिखने वाली जानकारी यहां से सेट करें।',
          steps: [
            'गैराज का नाम, मोबाइल नंबर, पता, GST नंबर, Invoice Prefix और अगला बिल नंबर दर्ज करें।',
            'डिफ़ॉल्ट बिल प्रकार: नई एंट्री के लिए Normal या GST चुनें।',
            'डिफ़ॉल्ट पेमेंट मोड: Cash, UPI, Bank या Other चुनें।',
            'बिल फुटर नोट: हर बिल के नीचे दिखने वाला धन्यवाद या नियम संदेश लिखें।',
          ],
        },
        {
          id: 'setting-security',
          title: '4. सुरक्षा सेटिंग (Security Settings)',
          badge: 'केवल Admin',
          desc: 'अनचाहे बदलाव रोकने और खाते को सुरक्षित रखने की सुविधा।',
          steps: [
            'ईमेल वेरिफिकेशन: अपने ईमेल की स्थिति देखें और ज़रूरत पर नया वेरिफिकेशन लिंक मंगाएं।',
            'Admin PIN: एडिट, डिलीट और गैराज सेटिंग्स को PIN से सुरक्षित रखें। बार-बार गलत PIN डालने पर सुरक्षा के लिए कुछ समय तक प्रवेश अस्थायी रूप से रुक जाता है।',
            'साइन आउट: काम खत्म होने पर सुरक्षित तरीके से बाहर निकलें।',
          ],
        },
        {
          id: 'setting-locker',
          title: '5. पेमेंट लॉकर सेटिंग (Payment Locker)',
          badge: 'केवल Admin',
          desc: 'डैशबोर्ड पर दिखने वाली बिलिंग, कलेक्शन और बकाया राशि को छिपाकर सुरक्षित रखें।',
          steps: [
            'सबसे पहले Locker PIN बनाएं, फिर मास्टर ON/OFF स्विच से लॉकर चालू या बंद करें।',
            'लॉक प्रकार चुनें: केवल PIN, Fingerprint (Admin के लिए), या दोनों।',
            'लॉक व्यवहार चुनें: Manual (बटन दबाने पर लॉक), On Leave (ऐप छोड़ने पर लॉक), या Timer (निश्चित समय बाद अपने आप लॉक)।',
            'PIN भूल जाने पर अनलॉक स्क्रीन से Forgot PIN विकल्प द्वारा ईमेल वेरिफाई करके नया PIN सेट कर सकते हैं।',
          ],
        },
        {
          id: 'setting-staff',
          title: '6. स्टाफ और अनुमति सेटिंग (Staff & Permissions)',
          badge: 'केवल Admin',
          desc: 'यह तय करें कि गैराज के डेटा तक किसकी पहुंच हो और वह क्या-क्या कर सके।',
          steps: [
            'Active Mode (Role Lock): Admin, Manager या Employee मोड बदलकर अनजाने बदलाव रोकें।',
            'स्टाफ प्रबंधन: Join Code शेयर करें, किसी भी स्टाफ को अस्थायी रूप से रोकें/चालू करें या हटाएं।',
            'कार्य समय (Access Schedule): तय करें कि स्टाफ किस दिन और किस समय के बीच ऐप उपयोग कर सकता है।',
            'पेज व एक्शन अनुमति: हर स्टाफ के लिए अलग से देखने, जोड़ने, बदलने या डिलीट करने के अधिकार तय करें।',
            'Payment Locker अनुमति: अनुमति प्राप्त स्टाफ केवल Admin द्वारा दिए गए PIN से ही राशि देख सकता है, लॉकर सेटिंग नहीं बदल सकता।',
            'बैकअप अनुमति: Admin तय कर सकता है कि किसे बैकअप लेने की अनुमति देनी है।',
          ],
        },
        {
          id: 'setting-backup',
          title: '7. बैकअप और डेटा सेटिंग (Backup & Data)',
          badge: 'केवल Admin',
          desc: 'अपने रिकॉर्ड का अतिरिक्त बैकअप लेने और सुरक्षित रखने के लिए।',
          steps: [
            'Google Drive जोड़ें और आखिरी बैकअप का समय देखें।',
            'Daily Auto-Backup और Sync on New Entry विकल्प अपनी ज़रूरत अनुसार ON/OFF करें।',
            'Full Backup पेज से मैनुअल बैकअप लें, Excel रिपोर्ट बनाएं और फाइल डाउनलोड करें।',
            'बैकअप से रिस्टोर करते समय आपके मौजूदा रिकॉर्ड सुरक्षित रहते हैं।',
          ],
        },
        {
          id: 'setting-preferences',
          title: '8. अलर्ट और प्राथमिकताएं (Alerts & Preferences)',
          badge: 'पसंद के अनुसार',
          desc: 'रोज़ के काम को आसान और तेज़ बनाने के लिए छोटे विकल्प।',
          steps: [
            'WhatsApp संदेश भाषा: बिल, उधारी और सर्विस रिमाइंडर की भाषा (हिंदी / English) चुनें।',
            'डुप्लीकेट गाड़ी नंबर चेतावनी: पहले से मौजूद गाड़ी नंबर दोबारा लिखने पर चेतावनी ON/OFF करें।',
            'Recycle Bin पुष्टि: एंट्री हटाने से पहले पुष्टि संदेश ON/OFF करें।',
          ],
        },
        {
          id: 'setting-about',
          title: '9. बारे में, नियम और सहायता (About & Help)',
          badge: 'सभी उपयोगकर्ता',
          desc: 'ऐप जानकारी, सहायता, गोपनीयता नीति और खाता विकल्प।',
          steps: [
            'ऐप नाम, वर्ज़न और लॉगिन किए गए गैराज का विवरण देखें।',
            'यहीं से User Guide, About Us, Contact Us, Privacy Policy, Terms & Conditions, Data Safety और Account Deletion पेज खोलें।',
            'Refresh & Reload: ऐप को दोबारा लोड करके नया अपडेट दिखाने के लिए उपयोग करें — इससे आपका डेटा या लॉगिन सुरक्षित रहता है।',
          ],
        },
      ],
    },
    {
      id: 'safety-tips',
      category: 'tips',
      title: '4. ज़रूरी टिप्स और डेटा सुरक्षा',
      subtitle: 'अपने गैराज के रिकॉर्ड हमेशा सुरक्षित और सही रखने के आसान नियम।',
      items: [
        {
          id: 'offline-sync',
          title: 'इंटरनेट धीमा होने पर क्या करें',
          desc: 'इंटरनेट कुछ देर धीमा या बंद होने पर भी आप काम जारी रख सकते हैं। नेटवर्क ठीक होते ही आपकी एंट्री अपडेट हो जाती हैं।',
        },
        {
          id: 'backup-rule',
          title: 'बैकअप फाइल और Excel में अंतर',
          desc: 'महीने में कम से कम एक बार Backup पेज से बैकअप फाइल डाउनलोड करके सुरक्षित रखें। Excel (.xlsx) फाइल देखने और प्रिंट करने के लिए होती है, जबकि डेटा वापस लाने (Restore) के लिए बैकअप फाइल उपयोग होती है।',
        },
        {
          id: 'staff-safety',
          title: 'शेयर किए गए फोन पर सुरक्षा नियम',
          desc: 'साझा फोन पर Admin PIN और Payment Locker हमेशा ON रखें। Delete, Permanent Delete और Backup के अधिकार केवल भरोसेमंद व्यक्ति को ही दें।',
        },
        {
          id: 'pdf-guide-tip',
          title: 'पढ़ने और शेयर करने के लिए PDF डाउनलोड करें',
          desc: 'ऊपर दिए गए "PDF डाउनलोड करें" बटन से आप इस पूरी गाइड को हिंदी या English में सेव कर सकते हैं और स्टाफ के साथ शेयर कर सकते हैं।',
        },
      ],
    },
  ],
};

const GUIDE_EN: UserGuideContent = {
  heroTitle: 'User Guide',
  heroSubtitle: 'A simple guide to using GK Auto Ledger, creating bills, and configuring every setting easily.',
  versionLabel: 'Version v2.4.0',
  downloadPdfLabel: 'Download PDF',
  generatingPdfLabel: 'Generating PDF...',
  searchPlaceholder: 'Search any feature or setting...',
  noResultsText: 'No matching guide topics found. Try a different keyword.',
  expandAllLabel: 'Expand All',
  collapseAllLabel: 'Collapse All',
  openSettingsLabel: 'Open Settings',
  categories: [
    { id: 'all', label: 'All' },
    { id: 'basics', label: 'Getting Started' },
    { id: 'daily', label: 'Daily Use' },
    { id: 'settings', label: 'Settings Guide' },
    { id: 'tips', label: 'Safety Tips' },
  ],
  quickChecklistTitle: '5 Essential Setup Steps for New Admins',
  quickChecklist: [
    'Open Settings → Garage & Billing to set your garage name, phone, address, Invoice Prefix, and next bill number.',
    'Open Settings → Security to verify your email address and create an Admin PIN.',
    'Open Settings → Payment Locker to set a Locker PIN and turn the Locker ON when needed.',
    'Open Settings → Staff & Permissions to share your Join Code and assign permissions to each staff member.',
    'Open Settings → Backup & Data to connect Google Drive and save your first backup.',
  ],
  sections: [
    {
      id: 'getting-started',
      category: 'basics',
      title: '1. Login & Getting Started',
      subtitle: 'How to start your account and use roles inside GK Auto Ledger.',
      items: [
        {
          id: 'login-methods',
          title: 'Google Sign-In & Email + Password',
          desc: 'Sign in using either your Google account or Email and Password. Always use an active email address when registering so verification and PIN reset work smoothly.',
        },
        {
          id: 'roles-overview',
          title: 'Admin, Manager & Staff Roles',
          desc: 'Separate roles help your workshop team work smoothly:',
          steps: [
            'Admin: Garage owner with full control over settings, billing, staff, backups, and the Payment Locker.',
            'Manager: Handles daily entries, payments, and reports while key security controls remain with Admin.',
            'Staff / Employee: After Admin approval, sees only the pages and actions granted by Admin.',
          ],
        },
        {
          id: 'join-code',
          title: 'Adding Staff via Join Code',
          desc: 'Copy your garage Join Code from Settings → Staff & Permissions and share it with your team. Staff enter the code while signing up, and Admin approves or declines requests in one tap.',
        },
      ],
    },
    {
      id: 'daily-operations',
      category: 'daily',
      title: '2. Daily Operations (Main Menus)',
      subtitle: 'Handle everyday workshop jobs quickly and cleanly.',
      items: [
        {
          id: 'dashboard',
          title: 'Dashboard Overview',
          desc: 'See Today’s Entries, Total Vehicles, In Workshop, Delivered This Month, Service Reminders, Payment Locker, and three quick buttons (Dues Payment · General A/C · Dealer A/C) on one screen.',
        },
        {
          id: 'vehicle-entry',
          title: 'Vehicle Entry',
          desc: 'Save vehicle details, work descriptions, spare parts, payments, and photos in one place.',
          steps: [
            'Enter the vehicle number, customer name, phone number, work, parts, and payment details to save an entry.',
            'Returning vehicle or customer details can be reused quickly without typing everything again.',
            'Always record the Meter Reading (KM) so upcoming Service Reminders stay accurate.',
            'When the job is complete, pick a Delivery Date and save to show the vehicle as "Delivered".',
          ],
        },
        {
          id: 'search',
          title: 'Search',
          desc: 'Type a vehicle number, owner name, phone number, bill number, or dealer name to instantly find matching records.',
        },
        {
          id: 'dues-payment',
          title: 'Dues Payment (Pending Balances)',
          desc: 'Collect pending customer bills via Cash, UPI, Bank, or Other payment modes. If a payment is entered by mistake, authorized users can safely reverse it.',
        },
        {
          id: 'general-ac',
          title: 'General Customer Account (General A/C)',
          desc: 'View regular customers who visit with more than one vehicle together in a single combined account and track their pending balance.',
        },
        {
          id: 'dealer-ac',
          title: 'Dealer Account (Car Bazar)',
          desc: 'Manage dealer vehicles, total billing, collected amounts, pending balances, and Excel account statements in one place.',
        },
        {
          id: 'service-reminders',
          title: 'Service Reminders',
          desc: 'Keep track of upcoming vehicle services and follow up with customers easily:',
          steps: [
            'Based on the meter reading and service details entered during billing, the app shows upcoming service dates.',
            'View upcoming, soon-due, and overdue reminders clearly in one list.',
            'Send ready-made WhatsApp service reminders to customers in a single tap.',
          ],
        },
        {
          id: 'reports-parts-bin',
          title: 'Reports, Parts, Phone Book & Recycle Bin',
          desc: 'Download PDF/Excel reports, maintain your spare parts list, contact customers directly from the Phone Book, and restore deleted entries from the Recycle Bin.',
        },
      ],
    },
    {
      id: 'settings-guide',
      category: 'settings',
      title: '3. Complete Settings Guide',
      subtitle: 'How to use every option inside Menu → Settings.',
      items: [
        {
          id: 'setting-profile',
          title: '1. Profile Setting',
          badge: 'All Users',
          desc: 'Manage your personal account details and password.',
          steps: [
            'View your Admin ID and trial/subscription status.',
            'Update your display name, phone number, and profile photo.',
            'View your registered email, update your password, and save preferences.',
            'Sign out safely whenever needed.',
          ],
        },
        {
          id: 'setting-general',
          title: '2. General Settings',
          badge: 'All Users',
          desc: 'Customize language and appearance to match your preference.',
          steps: [
            'Language: Switch the app between Hindi and English.',
            'Theme Mode: Choose Light or Dark mode.',
            'Wallpaper & Overlay: Pick a background and adjust darkness.',
            'Tap Save after making changes.',
          ],
        },
        {
          id: 'setting-garage',
          title: '3. Garage & Billing Settings',
          badge: 'Admin Only',
          desc: 'Set the details shown on your invoices and PDF bills.',
          steps: [
            'Enter garage name, phone number, address, GSTIN, Invoice Prefix, and next bill number.',
            'Default Bill Type: Pre-select Normal or GST for new entries.',
            'Default Payment Mode: Pre-select Cash, UPI, Bank, or Other.',
            'Bill Footer Note: Add a custom thank-you message or terms at the bottom of bills.',
          ],
        },
        {
          id: 'setting-security',
          title: '4. Security Settings',
          badge: 'Admin Only',
          desc: 'Protect edits, deletes, and garage settings from unwanted changes.',
          steps: [
            'Email Verification: Check your status and resend a verification link if needed.',
            'Admin PIN: Lock edits, deletes, and settings. Repeated wrong attempts temporarily pause access for safety.',
            'Sign Out: Log out cleanly when finished.',
          ],
        },
        {
          id: 'setting-locker',
          title: '5. Payment Locker Settings',
          badge: 'Admin Only',
          desc: 'Hide and protect billing, collection, and pending due amounts on the Dashboard.',
          steps: [
            'Create a Locker PIN first, then use the Master ON/OFF switch to enable or disable the Locker.',
            'Lock Type: Choose PIN Only, Fingerprint (for Admin), or both.',
            'Lock Behavior: Pick Manual (locks when you tap Lock), On Leave (locks when leaving the app), or Timer (locks after inactivity).',
            'Forgot PIN: Use Forgot PIN on the unlock screen to verify your email and set a new PIN.',
          ],
        },
        {
          id: 'setting-staff',
          title: '6. Staff & Permissions Settings',
          badge: 'Admin Only',
          desc: 'Decide who can access your garage and which actions they can perform.',
          steps: [
            'Active Mode (Role Lock): Switch between Admin, Manager, and Employee modes to avoid accidental changes.',
            'Staff Directory: Share your Join Code, pause/resume staff access temporarily, or remove staff.',
            'Working Hours (Access Schedule): Set days and opening/closing hours for staff access.',
            'Permissions: Choose allowed pages and View/Add/Edit/Delete/Export actions per staff member.',
            'Payment Locker Access: Authorized staff can only unlock amounts using the Admin’s PIN and cannot change Locker settings.',
            'Backup Access: Admin decides who is allowed to take backups.',
          ],
        },
        {
          id: 'setting-backup',
          title: '7. Backup & Data Settings',
          badge: 'Admin Only',
          desc: 'Keep extra backup copies of your records safely.',
          steps: [
            'Connect Google Drive and check the last backup date and time.',
            'Turn Daily Auto-Backup and Sync on New Entry ON or OFF as needed.',
            'Open the full Backup page for manual backups, Excel exports, and file downloads.',
            'Restoring from a backup keeps your existing records safe.',
          ],
        },
        {
          id: 'setting-preferences',
          title: '8. Alerts & Preferences',
          badge: 'Personalize',
          desc: 'Simple options to speed up daily workshop work.',
          steps: [
            'WhatsApp Message Language: Send bills, dues, and reminders in Hindi or English.',
            'Duplicate Vehicle Number Warning: Toggle alert when entering an already saved vehicle number.',
            'Confirm Before Recycle Bin: Ask for confirmation before moving an entry to the Recycle Bin.',
          ],
        },
        {
          id: 'setting-about',
          title: '9. About, Legal & Help',
          badge: 'All Users',
          desc: 'App details, help links, privacy policies, and account options.',
          steps: [
            'Check app name, version, and signed-in garage details.',
            'Open User Guide, About Us, Contact Us, Privacy Policy, Terms & Conditions, Data Safety, and Account Deletion.',
            'Refresh & Reload: Reloads the app to display the latest version while keeping your records and login safe.',
          ],
        },
      ],
    },
    {
      id: 'safety-tips',
      category: 'tips',
      title: '4. Essential Tips & Data Safety',
      subtitle: 'Simple habits to keep your workshop records accurate and protected.',
      items: [
        {
          id: 'offline-sync',
          title: 'Slow or Offline Internet',
          desc: 'Even if your internet slows down briefly, you can keep working smoothly and your updates apply once connectivity returns.',
        },
        {
          id: 'backup-rule',
          title: 'Backup File vs Excel File',
          desc: 'Download a backup copy at least once a month for extra safety. Excel (.xlsx) files are for viewing and printing, while the backup file is used when restoring records.',
        },
        {
          id: 'staff-safety',
          title: 'Shared Shop Device Security',
          desc: 'Keep Admin PIN and Payment Locker turned ON on shared phones. Grant Delete, Permanent Delete, and Backup permissions only to trusted people.',
        },
        {
          id: 'pdf-guide-tip',
          title: 'Download PDF for Reading & Sharing',
          desc: 'Tap "Download PDF" at the top of this page to save the full guide in Hindi or English and share it with your staff.',
        },
      ],
    },
  ],
};

export function getUserGuideContent(lang: Language): UserGuideContent {
  return lang === 'hi' ? GUIDE_HI : GUIDE_EN;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Fallback if a single very long token exceeds width
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates a crisp, multi-page A4 PDF using browser Canvas shaping so both
 * Hindi (Devanagari matras/conjuncts) and English render perfectly without
 * garbled characters.
 */
export async function downloadUserGuidePDF(
  lang: Language,
  garageName = ''
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font readiness rejects
    }
  }

  const content = getUserGuideContent(lang);
  const fontFamily =
    lang === 'hi'
      ? '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif'
      : '"Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';

  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const MARGIN_X = 68;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const TOP_Y = 76;
  const BOTTOM_LIMIT = PAGE_H - 86;

  const pages: HTMLCanvasElement[] = [];

  const createPage = (isFirst: boolean): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; y: number } => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    let y = TOP_Y;
    if (isFirst) {
      // Branded top hero banner
      ctx.fillStyle = '#1d4ed8';
      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, 178, 22);
      ctx.fill();

      ctx.fillStyle = '#dbeafe';
      ctx.font = `600 21px ${fontFamily}`;
      ctx.fillText(
        garageName ? `${garageName} · GK Auto Ledger` : 'GK Auto Ledger',
        MARGIN_X + 36,
        y + 46
      );

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 40px ${fontFamily}`;
      ctx.fillText(content.heroTitle, MARGIN_X + 36, y + 102);

      ctx.fillStyle = '#eff6ff';
      ctx.font = `400 21px ${fontFamily}`;
      const subLines = wrapCanvasText(ctx, content.heroSubtitle, CONTENT_W - 72);
      subLines.slice(0, 2).forEach((line, idx) => {
        ctx.fillText(line, MARGIN_X + 36, y + 138 + idx * 28);
      });

      y += 212;
    } else {
      // Subtle running header
      ctx.fillStyle = '#1e3a8a';
      ctx.font = `700 20px ${fontFamily}`;
      ctx.fillText(`GK Auto Ledger — ${content.heroTitle}`, MARGIN_X, y);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, y + 14);
      ctx.lineTo(PAGE_W - MARGIN_X, y + 14);
      ctx.stroke();
      y += 46;
    }
    pages.push(canvas);
    return { canvas, ctx, y };
  };

  let cur = createPage(true);

  const ensureSpace = (needed: number) => {
    if (cur.y + needed > BOTTOM_LIMIT) {
      cur = createPage(false);
    }
  };

  // Quick setup checklist card
  {
    cur.ctx.font = `400 21px ${fontFamily}`;
    const lineLists = content.quickChecklist.map((s, idx) =>
      wrapCanvasText(cur.ctx, `${idx + 1}. ${s}`, CONTENT_W - 64)
    );
    const totalLines = lineLists.reduce((sum, ls) => sum + ls.length, 0);
    const boxH = 74 + totalLines * 31 + lineLists.length * 8;
    ensureSpace(boxH + 20);

    cur.ctx.fillStyle = '#eff6ff';
    cur.ctx.strokeStyle = '#93c5fd';
    cur.ctx.lineWidth = 2;
    drawRoundedRect(cur.ctx, MARGIN_X, cur.y, CONTENT_W, boxH, 16);
    cur.ctx.fill();
    cur.ctx.stroke();

    cur.ctx.fillStyle = '#1e3a8a';
    cur.ctx.font = `700 24px ${fontFamily}`;
    cur.ctx.fillText(content.quickChecklistTitle, MARGIN_X + 28, cur.y + 42);

    let innerY = cur.y + 78;
    cur.ctx.fillStyle = '#1e293b';
    cur.ctx.font = `400 20px ${fontFamily}`;
    for (const lines of lineLists) {
      for (const line of lines) {
        cur.ctx.fillText(line, MARGIN_X + 30, innerY);
        innerY += 31;
      }
      innerY += 8;
    }
    cur.y += boxH + 34;
  }

  // Render sections & items
  for (const section of content.sections) {
    ensureSpace(120);

    // Section heading bar
    cur.ctx.fillStyle = '#f1f5f9';
    drawRoundedRect(cur.ctx, MARGIN_X, cur.y, CONTENT_W, 74, 14);
    cur.ctx.fill();
    cur.ctx.fillStyle = '#1d4ed8';
    drawRoundedRect(cur.ctx, MARGIN_X, cur.y, 10, 74, 5);
    cur.ctx.fill();

    cur.ctx.fillStyle = '#0f172a';
    cur.ctx.font = `700 27px ${fontFamily}`;
    cur.ctx.fillText(section.title, MARGIN_X + 26, cur.y + 34);
    cur.ctx.fillStyle = '#475569';
    cur.ctx.font = `400 19px ${fontFamily}`;
    cur.ctx.fillText(section.subtitle, MARGIN_X + 26, cur.y + 61);
    cur.y += 94;

    for (const item of section.items) {
      cur.ctx.font = `400 20px ${fontFamily}`;
      const descLines = wrapCanvasText(cur.ctx, item.desc, CONTENT_W - 48);
      const stepLines = (item.steps || []).map((st) =>
        wrapCanvasText(cur.ctx, `• ${st}`, CONTENT_W - 70)
      );
      const estHeight =
        54 +
        descLines.length * 29 +
        stepLines.reduce((sum, ls) => sum + ls.length * 28 + 6, 0) +
        20;

      ensureSpace(estHeight);

      cur.ctx.fillStyle = '#ffffff';
      cur.ctx.strokeStyle = '#e2e8f0';
      cur.ctx.lineWidth = 1.5;
      drawRoundedRect(cur.ctx, MARGIN_X, cur.y, CONTENT_W, estHeight, 12);
      cur.ctx.fill();
      cur.ctx.stroke();

      // Title (+ optional badge)
      cur.ctx.fillStyle = '#0f172a';
      cur.ctx.font = `700 22px ${fontFamily}`;
      cur.ctx.fillText(item.title, MARGIN_X + 24, cur.y + 34);

      if (item.badge) {
        cur.ctx.font = `600 16px ${fontFamily}`;
        const bw = cur.ctx.measureText(item.badge).width + 24;
        const bx = MARGIN_X + CONTENT_W - 22 - bw;
        cur.ctx.fillStyle = '#ede9fe';
        drawRoundedRect(cur.ctx, bx, cur.y + 13, bw, 28, 14);
        cur.ctx.fill();
        cur.ctx.fillStyle = '#5b21b6';
        cur.ctx.fillText(item.badge, bx + 12, cur.y + 32);
      }

      let iy = cur.y + 66;
      cur.ctx.fillStyle = '#334155';
      cur.ctx.font = `400 20px ${fontFamily}`;
      for (const line of descLines) {
        cur.ctx.fillText(line, MARGIN_X + 24, iy);
        iy += 29;
      }

      if (stepLines.length > 0) {
        iy += 4;
        cur.ctx.fillStyle = '#1e293b';
        cur.ctx.font = `400 19px ${fontFamily}`;
        for (const sl of stepLines) {
          for (const line of sl) {
            cur.ctx.fillText(line, MARGIN_X + 38, iy);
            iy += 28;
          }
          iy += 6;
        }
      }

      cur.y += estHeight + 16;
    }

    cur.y += 16;
  }

  // Footers with page numbering
  const totalPages = pages.length;
  const dateStr = new Date().toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN');
  pages.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, PAGE_H - 56);
    ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 56);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = `500 17px ${fontFamily}`;
    ctx.fillText(
      `GK Auto Ledger · ${content.versionLabel} · ${dateStr}`,
      MARGIN_X,
      PAGE_H - 28
    );
    const pageLabel =
      lang === 'hi'
        ? `पृष्ठ ${idx + 1} / ${totalPages}`
        : `Page ${idx + 1} of ${totalPages}`;
    const pw = ctx.measureText(pageLabel).width;
    ctx.fillText(pageLabel, PAGE_W - MARGIN_X - pw, PAGE_H - 28);
  });

  // Pack canvases into A4 jsPDF
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.9);
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  });

  pdf.save(
    lang === 'hi'
      ? 'GK_Auto_Ledger_User_Guide_HI.pdf'
      : 'GK_Auto_Ledger_User_Guide_EN.pdf'
  );
}
