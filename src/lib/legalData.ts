import type { Language, LegalSectionTab } from '../types/garage';

export const LEGAL_EFFECTIVE_DATE: Record<Language, string> = {
  hi: '1 जनवरी 2027',
  en: 'January 1, 2027',
};

export const LEGAL_CONTACT_EMAIL = 'gkcargarage@gmail.com';

export const LEGAL_JURISDICTION: Record<Language, string> = {
  hi: 'कोटा, राजस्थान, भारत',
  en: 'Kota, Rajasthan, India',
};

export interface LegalTextSection {
  id: string;
  heading: string;
  intro?: string;
  bullets?: string[];
  note?: string;
}

export interface DataSafetyRow {
  category: string;
  dataTypes: string;
  collected: string;
  shared: string;
  purpose: string;
  optional: string;
  storage: string;
}

export function getLegalTabParam(tab: LegalSectionTab): string {
  switch (tab) {
    case 'privacy':
      return 'privacy';
    case 'terms':
      return 'terms';
    case 'dataSafety':
      return 'data-safety';
    case 'deleteAccount':
      return 'delete-account';
  }
}

export function parseLegalTabParam(raw: string | null | undefined): LegalSectionTab | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v === 'privacy' || v === 'privacy-policy' || v === 'pp') return 'privacy';
  if (v === 'terms' || v === 'tc' || v === 'terms-and-conditions') return 'terms';
  if (v === 'data-safety' || v === 'datasafety' || v === 'safety') return 'dataSafety';
  if (v === 'delete-account' || v === 'deleteaccount' || v === 'account-deletion' || v === 'delete') {
    return 'deleteAccount';
  }
  return null;
}

export function buildPublicLegalUrl(tab: LegalSectionTab): string {
  if (typeof window === 'undefined') return `/?legal=${getLegalTabParam(tab)}`;
  return `${window.location.origin}/?legal=${getLegalTabParam(tab)}`;
}

export function getPrivacyPolicySections(lang: Language): LegalTextSection[] {
  if (lang === 'hi') {
    return [
      {
        id: 'super-admin-data',
        heading: '1.1 GK Auto Ledger (Super Admin) के प्रबंधन पैनल में दिखने वाला डेटा',
        intro:
          'यह जानकारी केवल अकाउंट पंजीकरण, अप्रूवल, सब्सक्रिप्शन सत्यापन, भुगतान जांच और तकनीकी सहायता के लिए उपयोग होती है:',
        bullets: [
          'अकाउंट व गैराज पंजीकरण जानकारी: नाम, ईमेल पता, मोबाइल नंबर, गैराज का नाम, भूमिका (Admin/Staff), प्रोफ़ाइल फोटो (यदि अपलोड हो), और अकाउंट स्टेटस।',
          'सब्सक्रिप्शन व भुगतान सत्यापन डेटा: स्थायी Admin ID (GK-ADM-XXXXXX), चुना गया प्लान, फ्री ट्रायल/सब्सक्रिप्शन तिथियाँ, सिस्टम घड़ी से छेड़छाड़ (Clock Tamper) अलर्ट फ़्लैग, भुगतान की राशि, UTR/रेफरेंस नंबर, अपलोड की गई पेमेंट रसीद का स्क्रीनशॉट और रिव्यू नोट्स।',
          'प्लेटफ़ॉर्म ऑडिट लॉग: ट्रायल शुरू होने, QR अनलॉक, रसीद जमा होने, सब्सक्रिप्शन एक्टिव/रिजेक्ट होने और अकाउंट स्थिति बदलने के टाइमस्टैम्प व सामान्य डिवाइस विवरण।',
        ],
      },
      {
        id: 'cloud-db-data',
        heading: '1.2 क्लाउड डेटाबेस (Google Firebase Cloud Firestore) में निजी रूप से सुरक्षित डेटा',
        intro:
          'आपका पूरा व्यावसायिक डेटा हर गैराज के लिए अलग (Isolated) रूप में Google Firebase Cloud Firestore में सुरक्षित रहता है। ऐप के सुरक्षा नियमों के अनुसार इस डेटा तक पहुँच केवल उसी गैराज के Admin और उसके द्वारा अधिकृत Staff/Manager को होती है — अन्य गैराज या ऐप के अंदर Super Admin इसे नहीं देख सकते:',
        bullets: [
          'वाहन एवं जॉब कार्ड एंट्री: गाड़ी नंबर, मॉडल, कंपनी, मीटर रीडिंग, कार्य विवरण, लाइन आइटम, बिल नंबर, Normal/GST बिल विवरण, स्टेटस, डिलीवरी तारीख और रिमार्क्स।',
          'ग्राहक एवं डीलर खाता डेटा: नाम, मोबाइल नंबर, वैकल्पिक नंबर, पता, GSTIN और ओपनिंग बैलेंस।',
          'भुगतान एवं बकाया रिकॉर्ड: ट्रांजैक्शन ID, बिल/एडवांस/फाइनल पेमेंट राशि, तारीख, भुगतान माध्यम (Cash/UPI/Bank/Card/Other), UTR/रेफरेंस, बकाया और रिवर्सल इतिहास।',
          'वर्कशॉप प्रबंधन रिकॉर्ड: स्पेयर पार्ट्स सूची, सर्विस रिमाइंडर, स्टाफ अनुमतियाँ, स्टाफ समय-सारणी (Schedule), एंट्री एडिट इतिहास और बैकअप रिकॉर्ड विवरण।',
          'पेमेंट लॉकर PIN: लॉकर PIN केवल एन्क्रिप्टेड हैश (SHA-256) के रूप में स्टोर होता है — कभी सामान्य टेक्स्ट में सेव नहीं किया जाता।',
        ],
        note: 'तकनीकी स्पष्टीकरण: किसी भी क्लाउड ऐप की तरह बैकएंड डेटाबेस Google Cloud / Firebase इन्फ्रास्ट्रक्चर पर होस्ट होता है, परंतु ऐप की सुरक्षा नीतियाँ हर गैराज के डेटा को पूरी तरह अलग और निजी रखती हैं।',
      },
      {
        id: 'drive-data',
        heading: '1.3 आपके Google Drive में सुरक्षित डेटा (वैकल्पिक)',
        bullets: [
          'जब Admin स्वयं अपना Google Drive कनेक्ट करता है, तब JSON बैकअप फाइलें और कंप्रेस की गई गाड़ी व बिल बुक की फोटो सीधे उसी Admin के अपने Google Drive में सेव होती हैं।',
          'GK Auto Ledger आपके Google Drive की किसी भी अन्य व्यक्तिगत फाइल को न देखता है और न ही बदलता है।',
        ],
      },
      {
        id: 'device-data',
        heading: '1.4 केवल आपके डिवाइस पर रहने वाला डेटा',
        bullets: [
          'फिंगरप्रिंट / बायोमेट्रिक (WebAuthn): फिंगरप्रिंट सत्यापन पूरी तरह आपके अपने फोन/टैबलेट के सुरक्षित सेंसर पर होता है। आपका असली फिंगरप्रिंट डेटा कभी भी GK Auto Ledger, Firebase या किसी सर्वर पर नहीं भेजा जाता।',
          'लोकल प्राथमिकताएँ: भाषा (हिंदी/अंग्रेज़ी), डार्क/लाइट थीम, लिस्ट सॉर्ट पसंद और गलत PIN प्रयासों का सुरक्षा टाइमर केवल आपके डिवाइस के लोकल स्टोरेज में रहते हैं।',
        ],
      },
      {
        id: 'permissions',
        heading: '1.5 ऐप द्वारा उपयोग की जाने वाली अनुमतियाँ (Permissions)',
        bullets: [
          'कैमरा: बारकोड स्कैन करने और गाड़ी/बिल बुक की फोटो लेने के लिए।',
          'इंटरनेट / नेटवर्क: सुरक्षित लॉगिन, लाइव क्लाउड सिंक और Google Drive बैकअप के लिए।',
          'फिंगरप्रिंट / बायोमेट्रिक (वैकल्पिक): पेमेंट लॉकर को आसानी से अनलॉक करने के लिए।',
          'स्टोरेज / फाइल डाउनलोड: PDF, Excel रिपोर्ट और JSON बैकअप सेव या इम्पोर्ट करने के लिए।',
        ],
      },
      {
        id: 'third-party',
        heading: '1.6 तृतीय-पक्ष सेवाएँ (Third-Party Services)',
        intro:
          'GK Auto Ledger केवल आवश्यक तकनीकी कार्य के लिए नीचे दी गई सेवाओं का उपयोग करता है। (यह ऐप किसी भी तृतीय-पक्ष कंपनी द्वारा प्रायोजित या प्रमाणित होने का दावा नहीं करता है।)',
        bullets: [
          'Google Firebase (Authentication & Cloud Firestore): सुरक्षित लॉगिन और क्लाउड डेटाबेस सिंक के लिए।',
          'Google Drive API (वैकल्पिक): केवल यूज़र द्वारा चुने गए बैकअप और फोटो स्टोरेज के लिए।',
          'WhatsApp: सर्विस रिमाइंडर भेजने पर यह सीधे आपके अपने WhatsApp ऐप को खोलता है — GK Auto Ledger आपके WhatsApp मैसेज नहीं पढ़ता और न ही स्वतः मैसेज भेजता है।',
        ],
      },
      {
        id: 'retention-deletion',
        heading: '1.7 डेटा सुरक्षा, बिक्री पर रोक और डिलीशन (Deletion)',
        bullets: [
          'हम आपका व्यक्तिगत या व्यावसायिक डेटा किसी विज्ञापन एजेंसी या तीसरे पक्ष को नहीं बेचते हैं और न ही किराए पर देते हैं।',
          'सभी डेटा ट्रांसफ़र सुरक्षित HTTPS एन्क्रिप्शन के माध्यम से होते हैं।',
          'आप कभी भी अपना डेटा JSON / Excel / PDF में एक्सपोर्ट कर सकते हैं और ऐप के "Delete Account" सेक्शन या gkcargarage@gmail.com पर ईमेल करके खाता व डेटा हटाने का अनुरोध कर सकते हैं।',
        ],
      },
      {
        id: 'children-updates',
        heading: '1.8 आयु सीमा एवं नीति में बदलाव',
        bullets: [
          'यह ऐप केवल गैराज/वर्कशॉप मालिकों, व्यवसायियों और अधिकृत स्टाफ (18+) के व्यावसायिक उपयोग के लिए है।',
          'आवश्यकतानुसार इस गोपनीयता नीति को अपडेट किया जा सकता है। अपडेट होने पर नई प्रभावी तिथि के साथ इसे इसी पेज पर प्रदर्शित किया जाएगा।',
        ],
      },
    ];
  }

  return [
    {
      id: 'super-admin-data',
      heading: '1.1 Data Visible in GK Auto Ledger (Super Admin) Management Panel',
      intro:
        'This data is used strictly for account onboarding, approval, subscription verification, payment review, and support:',
      bullets: [
        'Account & Garage Registration Info: Name, email address, phone number, garage name, role (Admin/Staff), optional profile photo, and account status.',
        'Subscription & Payment Verification Data: Permanent Admin ID (GK-ADM-XXXXXX), selected plan, trial/subscription dates, clock-tamper alert flag, payment amount, UTR/reference number, uploaded payment receipt screenshot, and review notes.',
        'Platform Audit Logs: Timestamps and basic device metadata for trial start, QR unlock, receipt submission, subscription activation/rejection, and account status changes.',
      ],
    },
    {
      id: 'cloud-db-data',
      heading: '1.2 Private Workshop & Billing Data Stored in Cloud Database (Google Firebase Cloud Firestore)',
      intro:
        'All workshop operational records are stored separately (isolated per garage) in Google Firebase Cloud Firestore. Under our security rules, only that garage’s Admin and authorized Staff/Managers can access this data inside the app — other garages and the app’s Super Admin cannot view it:',
      bullets: [
        'Vehicle & Job Card Entries: Registration number, model, make, odometer reading, work details, line items, bill number, Normal/GST bill breakdown, status, delivery date, and remarks.',
        'Customer & Dealer Accounts: Name, phone, alternate phone, address, GSTIN, and opening balance.',
        'Payments & Dues Records: Transaction ID, bill/advance/final payment amounts, dates, payment mode (Cash/UPI/Bank/Card/Other), UTR/reference, dues, and reversal logs.',
        'Workshop Management Records: Spare parts catalog, service reminders, staff permissions, working-hour schedule, edit history, and backup log metadata.',
        'Payment Locker PIN: Stored strictly as a salted SHA-256 cryptographic hash — never in plain text.',
      ],
      note: 'Technical note: Like any cloud-hosted application, backend database infrastructure runs on Google Cloud / Firebase, while application security rules keep each garage’s workspace isolated and private.',
    },
    {
      id: 'drive-data',
      heading: '1.3 Data Stored in Your Own Google Drive (Optional)',
      bullets: [
        'When an Admin connects Google Drive, JSON backup files and compressed vehicle/bill book photos are saved directly inside that Admin’s own Google Drive.',
        'GK Auto Ledger does not read, browse, or modify any other personal files in your Google Drive.',
      ],
    },
    {
      id: 'device-data',
      heading: '1.4 Device-Local Data',
      bullets: [
        'Fingerprint / Biometric (WebAuthn): Biometric verification runs entirely on your device’s secure hardware sensor. Your raw fingerprint data never leaves your device and is never sent to GK Auto Ledger, Firebase, or any server.',
        'Local Preferences: Language (Hindi/English), theme, list sort preferences, and failed-PIN lockout timer stay locally on your device.',
      ],
    },
    {
      id: 'permissions',
      heading: '1.5 Permissions Used by the App',
      bullets: [
        'Camera: Used solely for barcode scanning and capturing vehicle or bill book photos.',
        'Internet / Network: Used for authentication, live cloud sync, and Google Drive backups.',
        'Biometric / Fingerprint (Optional): Used locally to unlock the Payment Locker.',
        'Storage / File Downloads: Used for exporting/importing PDF, Excel, and JSON backups.',
      ],
    },
    {
      id: 'third-party',
      heading: '1.6 Third-Party Services',
      intro:
        'GK Auto Ledger uses the following third-party services strictly for core functionality. (Use of these services does not imply endorsement, sponsorship, or partnership with those providers.)',
      bullets: [
        'Google Firebase (Authentication & Cloud Firestore): Secure sign-in and cloud database synchronization.',
        'Google Drive API (Optional): User-initiated backups and photo storage in the Admin’s own Drive.',
        'WhatsApp: Service reminder buttons open your own WhatsApp app directly — GK Auto Ledger does not read WhatsApp chats or send messages in the background.',
      ],
    },
    {
      id: 'retention-deletion',
      heading: '1.7 Data Security, No Data Sale & Deletion',
      bullets: [
        'We do not sell or rent personal or business data to advertisers or third parties.',
        'All network data is encrypted in transit over HTTPS.',
        'You can export your data anytime (JSON / Excel / PDF) and request permanent account and data deletion via the in-app "Delete Account" tab or by emailing gkcargarage@gmail.com.',
      ],
    },
    {
      id: 'children-updates',
      heading: '1.8 Audience & Policy Updates',
      bullets: [
        'GK Auto Ledger is intended strictly for business use by garage/workshop owners and authorized staff (18+).',
        'We may update this Privacy Policy as needed. Updated versions will appear on this page with the revised effective date.',
      ],
    },
  ];
}

export function getTermsSections(lang: Language): LegalTextSection[] {
  if (lang === 'hi') {
    return [
      {
        id: 'purpose',
        heading: '2.1 सेवा का उद्देश्य और व्यावसायिक उपयोग',
        intro:
          'GK Auto Ledger ऑटोमोबाइल गैराज, वर्कशॉप और सर्विस सेंटर के लिए डिजिटल वाहन रिकॉर्ड, बिलिंग (Normal/GST), भुगतान व बकाया ट्रैकिंग, सर्विस रिमाइंडर, रिपोर्ट और स्टाफ प्रबंधन का एक सॉफ्टवेयर टूल है। ऐप का उपयोग करके आप इन सभी नियमों व शर्तों से सहमत होते हैं।',
      },
      {
        id: 'free-trial',
        heading: '2.2 फ्री ट्रायल और दुरुपयोग पर कार्रवाई',
        bullets: [
          'नए पात्र Admin खातों को GK Auto Ledger की नीति के अनुसार सीमित अवधि का फ्री ट्रायल दिया जा सकता है।',
          'ट्रायल अवधि में बदलाव: GK Auto Ledger को आवश्यकतानुसार बिना पूर्व सूचना के फ्री ट्रायल की अवधि को कम या ज़्यादा करने (या बंद करने) का पूरा अधिकार है।',
          'गलत इस्तेमाल पर निष्क्रियण (Deactivation): यदि कोई यूज़र/Admin फ्री ट्रायल का गलत इस्तेमाल करता है — जैसे नकली/डुप्लीकेट अकाउंट बनाना, डिवाइस की तारीख या समय (Date/Time) बदलकर ट्रायल बढ़ाने की कोशिश करना, या किसी अन्य तकनीकी छेड़छाड़ का प्रयास करना — तो GK Auto Ledger उसका अकाउंट तुरंत अस्थायी या स्थायी रूप से Deactivate / Block कर सकता है।',
        ],
      },
      {
        id: 'subscription-payment',
        heading: '2.3 सब्सक्रिप्शन, भुगतान सत्यापन और एक्टिवेशन समय',
        bullets: [
          'भुगतान रिफ्लेक्ट होना अनिवार्य: किसी भी यूज़र/Admin की सब्सक्रिप्शन तब तक एक्टिव नहीं होगी, जब तक उसका भुगतान GK Auto Ledger के खाते में वास्तविक रूप से प्राप्त (Reflect) नहीं हो जाता। केवल स्क्रीनशॉट या UTR भेजना भुगतान की पुष्टि नहीं माना जाएगा।',
          '24 घंटे में एक्टिवेशन: GK Auto Ledger के खाते में भुगतान प्राप्त (Reflect) होने और सही रसीद/UTR सत्यापन के बाद 24 घंटे के भीतर अकाउंट एक्टिवेट कर दिया जाएगा।',
          'बैंक/UPI ट्रांज़ैक्शन विफलता: यदि यूज़र/Admin के बैंक खाते से पैसे कट गए हों, परंतु वह राशि GK Auto Ledger के खाते में प्राप्त (Reflect) न हुई हो, तो इसकी पूरी ज़िम्मेदारी संबंधित Admin/यूज़र (और उनके बैंक/पेमेंट ऐप) की होगी — GK Auto Ledger की कोई ज़िम्मेदारी नहीं होगी।',
          'प्लान और शुल्क में बदलाव: आवश्यकता पड़ने पर GK Auto Ledger द्वारा सब्सक्रिप्शन अवधि (Period) और सब्सक्रिप्शन राशि (Amount) में बदलाव किए जा सकते हैं।',
        ],
      },
      {
        id: 'fraud-payment',
        heading: '2.4 वैध भुगतान एवं धोखाधड़ी से बचाव (महत्वपूर्ण सलाह)',
        bullets: [
          'सभी सब्सक्राइबरों/यूज़र्स को सलाह दी जाती है कि ऐप की सब्सक्रिप्शन खरीदने के लिए किसी भी गैर-कानूनी तरीके, चोरी, साइबर फ्रॉड, अनधिकृत कार्ड/अकाउंट या अवैध धनराशि का उपयोग बिल्कुल न करें।',
          'यदि किसी सब्सक्राइबर द्वारा ऐसे किसी फ्रॉड या गैर-कानूनी पैसे से भुगतान किया जाता है, तो उससे होने वाली किसी भी कानूनी कार्रवाई, बैंक होल्ड, शिकायत, जांच या नुकसान की पूरी ज़िम्मेदारी संबंधित सब्सक्राइबर की होगी — GK Auto Ledger की कोई ज़िम्मेदारी नहीं होगी, और ऐसा अकाउंट तुरंत निलंबित/बंद किया जा सकता है।',
        ],
      },
      {
        id: 'account-staff',
        heading: '2.5 खाता सुरक्षा, Admin और स्टाफ की ज़िम्मेदारी',
        bullets: [
          'अपने लॉगिन विवरण, पासवर्ड और पेमेंट लॉकर PIN की सुरक्षा की ज़िम्मेदारी संबंधित Admin/यूज़र की होगी।',
          'Admin द्वारा जोड़े गए किसी भी Staff/Manager और उन्हें दी गई अनुमतियों (एंट्री, पेमेंट, डिलीट, लॉकर अनलॉक आदि) के उपयोग की पूरी ज़िम्मेदारी Admin की होगी।',
        ],
      },
      {
        id: 'billing-backup',
        heading: '2.6 बिलिंग, GST और बैकअप की ज़िम्मेदारी',
        bullets: [
          'ऐप में दर्ज किए गए बिल, दरें, GST प्रतिशत, डिस्काउंट और भुगतान विवरण की सटीकता की जांच करना तथा कानूनी/टैक्स फाइलिंग (CA के माध्यम से) की ज़िम्मेदारी उपयोगकर्ता की होगी।',
          'क्लाउड सिंक के अलावा नियमित रूप से Google Drive बैकअप या JSON/Excel एक्सपोर्ट लेने की सलाह दी जाती है। उपयोगकर्ता की गलती से डिलीट हुए डेटा या डिवाइस खराब होने पर GK Auto Ledger ज़िम्मेदार नहीं होगा।',
        ],
      },
      {
        id: 'prohibited',
        heading: '2.7 निषिद्ध उपयोग (Prohibited Use)',
        intro:
          'आप इस ऐप का उपयोग किसी भी गैर-कानूनी गतिविधि, धोखाधड़ी, नकली बिलिंग, डेटा चोरी, रिवर्स-इंजीनियरिंग या ऐप की सुरक्षा प्रणालियों को बाईपास करने के लिए नहीं करेंगे।',
      },
      {
        id: 'availability',
        heading: '2.8 सेवा की उपलब्धता और दायित्व की सीमा',
        bullets: [
          'इंटरनेट समस्या, सर्वर रखरखाव या तृतीय-पक्ष सेवाओं (Google/Firebase) में रुकावट के कारण सेवा अस्थायी रूप से बाधित हो सकती है।',
          'यह सेवा "जैसी है" (As-Is) आधार पर दी जाती है। किसी भी अप्रत्यक्ष व्यावसायिक हानि या डेटा व्यवधान के लिए GK Auto Ledger उत्तरदायी नहीं होगा।',
        ],
      },
      {
        id: 'jurisdiction',
        heading: '2.9 लागू कानून, न्यायक्षेत्र और संपर्क',
        bullets: [
          'ये नियम एवं शर्तें भारत के कानूनों (Digital Personal Data Protection Act, 2023 सहित) के अनुसार लागू होंगे।',
          'किसी भी प्रकार के विवाद का विशेष न्यायक्षेत्र कोटा, राजस्थान के सक्षम न्यायालयों के अधीन होगा।',
          'संपर्क ईमेल: gkcargarage@gmail.com',
        ],
      },
    ];
  }

  return [
    {
      id: 'purpose',
      heading: '2.1 Purpose of Service & Business Use',
      intro:
        'GK Auto Ledger is a software management tool for automobile garages, workshops, and service centers providing vehicle entries, billing (Normal/GST), payment & dues tracking, service reminders, reports, and staff permissions. By using the app, you agree to these Terms & Conditions.',
    },
    {
      id: 'free-trial',
      heading: '2.2 Free Trial & Misuse Policy',
      bullets: [
        'Eligible new Admin accounts may receive a limited-time free trial as determined by GK Auto Ledger.',
        'Trial Duration Changes: GK Auto Ledger reserves the right to increase, reduce, or discontinue the free trial period at any time without prior notice.',
        'Deactivation for Misuse: If any user/Admin misuses the free trial — including creating duplicate/fake accounts, altering device date/time to extend the trial, or attempting technical tampering — GK Auto Ledger may immediately suspend or permanently deactivate the account.',
      ],
    },
    {
      id: 'subscription-payment',
      heading: '2.3 Subscription, Payment Verification & Activation Time',
      bullets: [
        'Payment Must Reflect: A subscription will only be activated once payment has actually reflected (received) in GK Auto Ledger’s account. Submitting a screenshot or UTR alone does not confirm payment.',
        'Activation Within 24 Hours: Once payment reflects and valid receipt/UTR verification is completed, the account will be activated within 24 hours.',
        'Bank/UPI Debit Without Reflection: If money is debited from the user’s/Admin’s bank account but does not reflect in GK Auto Ledger’s account, the sole responsibility rests with the user/Admin (and their bank/payment provider). GK Auto Ledger is not liable for such failed or pending transactions.',
        'Plan & Pricing Changes: GK Auto Ledger reserves the right to modify subscription duration (period) and subscription fees (amount) when needed.',
      ],
    },
    {
      id: 'fraud-payment',
      heading: '2.4 Legitimate Payment & Fraud Advisory (Important)',
      bullets: [
        'Users/subscribers are strictly advised never to use illegal, stolen, unauthorized, or fraudulent funds/cards/accounts to purchase a subscription.',
        'If any subscriber pays using fraudulent or unlawful funds, all resulting legal consequences, bank holds, complaints, investigations, or losses are the sole responsibility of that subscriber — GK Auto Ledger bears zero liability and may immediately suspend or terminate the account.',
      ],
    },
    {
      id: 'account-staff',
      heading: '2.5 Account Security, Admin & Staff Responsibility',
      bullets: [
        'Users/Admins are responsible for safeguarding their login credentials, passwords, and Payment Locker PIN.',
        'The Admin bears full responsibility for all Staff/Manager accounts they link and all permissions granted (entry creation, payments, deletion, locker unlock, etc.).',
      ],
    },
    {
      id: 'billing-backup',
      heading: '2.6 Billing, GST & Backup Responsibility',
      bullets: [
        'Users are responsible for verifying the accuracy of entered bills, rates, GST percentages, discounts, and payment figures, as well as legal/tax filings with their Chartered Accountant (CA).',
        'In addition to cloud sync, users are encouraged to maintain regular Google Drive backups or JSON/Excel exports. GK Auto Ledger is not responsible for accidental deletions or device loss.',
      ],
    },
    {
      id: 'prohibited',
      heading: '2.7 Prohibited Use',
      intro:
        'You agree not to use GK Auto Ledger for any unlawful purpose, fraud, fake invoicing, data theft, reverse engineering, or attempting to bypass security controls.',
    },
    {
      id: 'availability',
      heading: '2.8 Service Availability & Limitation of Liability',
      bullets: [
        'Service may occasionally be interrupted due to internet connectivity, maintenance, or third-party infrastructure outages (Google/Firebase).',
        'The service is provided "As-Is". GK Auto Ledger is not liable for any indirect business losses, lost revenue, or data interruptions.',
      ],
    },
    {
      id: 'jurisdiction',
      heading: '2.9 Governing Law, Jurisdiction & Contact',
      bullets: [
        'These Terms & Conditions are governed by the laws of India (including the Digital Personal Data Protection Act, 2023).',
        'Any disputes are subject to the exclusive jurisdiction of the competent courts in Kota, Rajasthan, India.',
        'Contact Email: gkcargarage@gmail.com',
      ],
    },
  ];
}

export function getDataSafetyRows(lang: Language): DataSafetyRow[] {
  if (lang === 'hi') {
    return [
      {
        category: 'व्यक्तिगत जानकारी (Personal Info)',
        dataTypes: 'नाम, ईमेल पता, मोबाइल नंबर, पता',
        collected: 'हाँ',
        shared: 'नहीं (तीसरे पक्ष को नहीं बेचा जाता)',
        purpose: 'अकाउंट लॉगिन, गैराज पहचान, ग्राहक रिकॉर्ड और सहायता',
        optional: 'ग्राहक पता/वैकल्पिक नंबर वैकल्पिक हैं',
        storage: 'Firebase Auth / Cloud Firestore',
      },
      {
        category: 'वित्तीय एवं बिलिंग जानकारी (Financial Info)',
        dataTypes: 'बिल/GST विवरण, भुगतान राशि, बकाया, UTR/पेमेंट रसीद',
        collected: 'हाँ',
        shared: 'नहीं',
        purpose: 'वर्कशॉप लेजर, GST बिलिंग और सब्सक्रिप्शन सत्यापन',
        optional: 'सब्सक्रिप्शन रसीद केवल पेमेंट पर',
        storage: 'Cloud Firestore (गैराज के लिए निजी)',
      },
      {
        category: 'फोटो और मीडिया (Photos)',
        dataTypes: 'गाड़ी फोटो, बिल बुक फोटो, पेमेंट रसीद, प्रोफ़ाइल फोटो',
        collected: 'हाँ (केवल यूज़र द्वारा अपलोड)',
        shared: 'नहीं',
        purpose: 'वर्कशॉप रिकॉर्ड प्रूफ और पेमेंट सत्यापन',
        optional: 'हाँ (वैकल्पिक)',
        storage: 'Admin का Google Drive / Firestore',
      },
      {
        category: 'सुरक्षा एवं लॉकर (Auth / Security)',
        dataTypes: 'पेमेंट लॉकर PIN (SHA-256 हैश), फिंगरप्रिंट (लोकल सेंसर)',
        collected: 'PIN केवल हैश; फिंगरप्रिंट कभी नहीं',
        shared: 'नहीं',
        purpose: 'डैशबोर्ड पेमेंट लॉकर सुरक्षा',
        optional: 'हाँ (वैकल्पिक)',
        storage: 'हैश Firestore में / फिंगरप्रिंट केवल डिवाइस पर',
      },
      {
        category: 'ऐप गतिविधि / ऑडिट लॉग',
        dataTypes: 'एंट्री बदलाव इतिहास, सब्सक्रिप्शन/ट्रायल सुरक्षा लॉग',
        collected: 'हाँ',
        shared: 'नहीं',
        purpose: 'धोखाधड़ी रोकथाम, ट्रायल सुरक्षा और अकाउंट ऑडिट',
        optional: 'नहीं (सुरक्षा हेतु आवश्यक)',
        storage: 'Cloud Firestore',
      },
      {
        category: 'डिवाइस एवं ऐप IDs',
        dataTypes: 'Firebase UID, स्थायी Admin ID (GK-ADM-XXXXXX)',
        collected: 'हाँ',
        shared: 'नहीं',
        purpose: 'खाता पहचान और सुरक्षित एक्सेस नियंत्रण',
        optional: 'नहीं',
        storage: 'Firebase Auth / Cloud Firestore',
      },
    ];
  }

  return [
    {
      category: 'Personal Info',
      dataTypes: 'Name, Email address, Phone number, Address',
      collected: 'Yes',
      shared: 'No (Never sold to third parties)',
      purpose: 'Account auth, garage identity, customer records & support',
      optional: 'Address / alt phone optional',
      storage: 'Firebase Auth / Cloud Firestore',
    },
    {
      category: 'Financial & Billing Info',
      dataTypes: 'Bills, GST details, payment amounts, dues, UTR / receipt proof',
      collected: 'Yes',
      shared: 'No',
      purpose: 'Workshop ledger, GST billing & subscription verification',
      optional: 'Subscription proof only when paying',
      storage: 'Cloud Firestore (garage-isolated)',
    },
    {
      category: 'Photos & Media',
      dataTypes: 'Vehicle photos, bill book photos, payment receipt, profile photo',
      collected: 'Yes (user-uploaded only)',
      shared: 'No',
      purpose: 'Workshop documentation & payment verification',
      optional: 'Yes',
      storage: 'Admin Google Drive / Firestore',
    },
    {
      category: 'Security & Biometrics',
      dataTypes: 'Locker PIN (salted SHA-256 hash), Fingerprint (device-local)',
      collected: 'PIN hash only; raw fingerprint NEVER collected',
      shared: 'No',
      purpose: 'Payment Locker security',
      optional: 'Yes',
      storage: 'Hash in Firestore / Biometric on device only',
    },
    {
      category: 'App Activity / Audit Logs',
      dataTypes: 'Entry edit history, trial/QR/receipt security logs',
      collected: 'Yes',
      shared: 'No',
      purpose: 'Fraud prevention, trial integrity & account auditing',
      optional: 'No (required for security)',
      storage: 'Cloud Firestore',
    },
    {
      category: 'User & Device IDs',
      dataTypes: 'Firebase UID, immutable Admin ID (GK-ADM-XXXXXX)',
      collected: 'Yes',
      shared: 'No',
      purpose: 'Authentication & role-based access control',
      optional: 'No',
      storage: 'Firebase Auth / Cloud Firestore',
    },
  ];
}

export function getDataSafetyHighlights(lang: Language): { title: string; desc: string }[] {
  if (lang === 'hi') {
    return [
      { title: 'डेटा ट्रांसफ़र एन्क्रिप्टेड है', desc: 'सभी डेटा सुरक्षित HTTPS कनेक्शन के माध्यम से भेजा जाता है।' },
      { title: 'कोई विज्ञापन SDK या डेटा बिक्री नहीं', desc: 'GK Auto Ledger आपका डेटा किसी विज्ञापन कंपनी को नहीं बेचता है।' },
      { title: 'डेटा डिलीशन अनुरोध उपलब्ध', desc: 'यूज़र इन-ऐप और पब्लिक वेब लिंक/ईमेल दोनों से अकाउंट डिलीट करने का अनुरोध कर सकते हैं।' },
      { title: 'Play Console के लिए तैयार', desc: 'Google Play Data Safety फॉर्म भरते समय यही श्रेणियाँ और घोषणाएँ उपयोग की जा सकती हैं।' },
    ];
  }
  return [
    { title: 'Data Encrypted in Transit', desc: 'All network communication is secured over HTTPS.' },
    { title: 'No Ads SDK & No Data Sale', desc: 'GK Auto Ledger never sells user or customer data to advertisers or brokers.' },
    { title: 'Account Deletion Supported', desc: 'Users can request deletion both inside the app and via the public web URL / email.' },
    { title: 'Aligned With Play Console Form', desc: 'Matches the exact disclosures required for Google Play Data Safety submission.' },
  ];
}
