// Arabic is the canonical copy; English mirrors the same keys. tests/i18n.test.js keeps both in sync.
import { SUBMIT_COPY } from './i18n-submit.js'
export const LANG_STORAGE_KEY = 'tabsur-lang'
export const LANGUAGES = Object.freeze(['ar', 'en'])

export function readStoredLanguage(storage) {
  try { return storage.getItem(LANG_STORAGE_KEY) === 'en' ? 'en' : 'ar' } catch { return 'ar' }
}

export function saveLanguage(storage, lang) {
  try { storage.setItem(LANG_STORAGE_KEY, lang === 'en' ? 'en' : 'ar') } catch { /* Storage may be unavailable. */ }
}

export const translations = {
  ar: {
    code: 'ar', dir: 'rtl', locale: 'ar-SA',
    toggle: { short: 'EN', aria: 'Switch to English' },
    nav: {
      aria: 'التنقل الرئيسي', brandAria: 'معسكر تَبصَّر', organizerAria: 'أمانة منطقة المدينة المنورة — الجهة المالكة',
      brandBig: 'معسكر تَبصَّر', brandSmall: 'TABSUR · CITY MARKETING CAMP',
      camp: 'المعسكر', tracks: 'المسارات', remote: 'عن بُعد', remoteBadge: 'أونلاين', who: 'الفئة المستهدفة', days: 'الأيام',
      partners: 'الجهات المسؤولة', sponsors: 'الرعاة',
      themeAria: 'الوضع الداكن', themeToLight: 'تفعيل الوضع الفاتح', themeToDark: 'تفعيل الوضع الداكن',
      submit: 'تسليم الفيديو', submitBadge: 'انتهى', attach: 'إرفاق عملي', menu: 'القائمة',
    },
    footer: {
      brandBig: 'معسكر تَبصَّر', brandSmall: 'TABSUR · INSIGHT', rights: '© 2026 تَبصَّر · جميع الحقوق محفوظة', contact: 'تواصل معنا',
      tagline: 'نحكي قصة التحوّل كما عاشها الناس.',
      desc: 'معسكر إنتاجي مكثف يعيد تقديم المدينة المنورة بصريًا، بدمج تسويق المدن والذكاء الاصطناعي وصناعة المحتوى.',
      discover: 'اكتشف', about: 'عن المعسكر', tracks: 'مسارات التحدّي', remote: 'المسار عن بُعد', timeline: 'المسار', outputs: 'المخرجات',
      contactTitle: 'تواصل', location: 'المدينة المنورة · KSA', admin: 'لوحة الإدارة',
    },
    home: {
      hero: {
        title: 'تَبصَّر', sub: 'نحكي قصة التحوّل كما عاشها الناس.',
        desc: 'تجربة إنتاجية مكثفة تعيد اكتشاف المدينة المنورة، وتروي قصة تحوّلها بصريًا كما عاشها الناس، بدمج الذكاء الاصطناعي وصناعة المحتوى.',
        about: 'اكتشف الفكرة', remote: 'المسار عن بُعد', remoteArrow: '←',
        facts: ['المدينة المنورة · السعودية', '4 أيام مكثفة', '100 موهبة مستهدفة', 'مخرجات قابلة للنشر'],
        scroll: 'اسحب للأسفل',
      },
      about: {
        stats: ['أيام مكثفة', 'مشارك مستهدف', 'تطبيق عملي', 'مسارات تحدٍّ'],
        alt: 'ساحة عامة في المدينة المنورة', tag: 'عن المعسكر', title: 'من عرض الأماكن إلى رواية تجربة مدينة',
        text: 'تَبصَّر لا يكتفي بالترويج للمدينة، بل يعيد اكتشافها وفهم تحوّلها وسرد قصتها بصريًا كما عاشها الناس — بمحتوى قابل للنشر يبرز التطور الحضري والإنساني.',
      },
      pillars: {
        eyebrow: 'المسارات', title: 'مسارات التحدي',
        lead: 'أربع زوايا تروي تحوّل المدينة. يختار كل فريق مسارًا يبني عليه عمله الإنتاجي، بما يضمن تغطية متكاملة للقصة الحضرية والإنسانية.',
        prev: 'السابق', next: 'التالي', prevGlyph: '→', nextGlyph: '←',
        items: [
          { num: 'المسار / 01', title: 'الوجهة وتجربة الزائر', alt: 'زوار يستكشفون سوق التمور في المدينة المنورة', desc: 'تقديم المدينة كوجهة غنية بالتجارب الدينية والثقافية والسياحية، وتشجيع الزائر على اكتشاف مساراتها ووجهاتها المحلية.' },
          { num: 'المسار / 02', title: 'جودة الحياة', alt: 'مساحات عامة وتنقل ذكي في المدينة', desc: 'رواية تطور المساحات العامة والخدمات والتنقل والحلول الذكية، وإظهار أثرها في تجربة الإنسان اليومية داخل المدينة.' },
          { num: 'المسار / 03', title: 'الاستثمار والفرص', alt: 'لقاء أعمال في ساحة تجارية', desc: 'إظهار المدينة كبيئة واعدة للقطاع الخاص ورواد الأعمال، وإبراز فرص السياحة والضيافة والمساحات العامة والشراكات.' },
          { num: 'المسار / 04', title: 'الهوية والسردية', alt: 'جلسة تراثية ورواية قصص المدينة', desc: 'ربط التطوير الحديث بروح المدينة وذاكرتها البصرية، وسرد قصص سكانها وزوارها بما يحفظ أصالتها ويجدد صورتها.' },
        ],
      },
      who: {
        eyebrow: 'الفئة المستهدفة', title: 'لصنّاع المحتوى والتسويق والذكاء الاصطناعي',
        lead: 'نبحث عن مواهب قادرة على تحويل المدينة إلى قصة: فيديو، كتابة، تصميم، تسويق، أو أدوات ذكاء اصطناعي توليدي.',
        cards: [
          { title: 'صانع محتوى', desc: 'تحوّل القصص والتجارب اليومية إلى محتوى بصري قابل للنشر والانتشار.' },
          { title: 'متخصّص AI', desc: 'تستخدم الذكاء الاصطناعي لتوليد الأفكار، كتابة السيناريو، وتحسين الإنتاج.' },
          { title: 'مسوّق مدن', desc: 'تفهم بناء الصورة الذهنية وتعرف كيف تُترجم تجربة المدينة إلى رسالة واضحة.' },
          { title: 'مصمّم', desc: 'تبني هوية بصرية ورسائل تصميمية تعكس روح المدينة وتحولها.' },
        ],
      },
      timeline: {
        eyebrow: 'رحلة المشاركين', title: 'من الفهم إلى الإطلاق',
        lead: 'رحلة مكثفة تمزج التعلم بالتطبيق، وتنتهي بمحتوى قابل للنشر يخدم صورة المدينة وتجربة الزائر.',
        days: [
          { time: 'اليوم 01 — الفهم', day: 'اليوم 01', title: 'تسويق المدن والسرد الحضري', items: ['خصوصية المدينة المنورة', 'فهم التحوّل الحضري والإنساني', 'تكوين الفرق واختيار المسارات'] },
          { time: 'اليوم 02 — الاكتشاف', day: 'اليوم 02', title: 'الأفكار والزوايا الجديدة', items: ['استخدام AI لتوليد الأفكار', 'تحليل الجمهور والرسائل', 'تطوير زوايا محتوى قابلة للنشر'] },
          { time: 'اليوم 03 — الإنتاج', day: 'اليوم 03', title: 'من السيناريو إلى النموذج', items: ['كتابة السيناريو وبناء القصة', 'تصوير وتصميم ومونتاج', 'تحسين المخرجات بالذكاء الاصطناعي'] },
          { time: 'اليوم 04 — الختام الحضوري', day: 'اليوم 04', title: 'الختام الحضوري ومرحلة الإنجاز', items: ['آخر يوم حضوري، ومراجعة تقدّم كل فريق مع المدرّبين', 'تواصل الفرق العمل عن بُعد حتى الموعد النهائي للتسليم: 28 نوفمبر', 'يُعلن موعد حفل عرض الأعمال والتكريم لاحقًا'] },
        ],
      },
      prizes: {
        eyebrow: 'الجوائز', title: 'جوائز معسكر تَبصَّر',
        lead: 'تُمنح الجوائز المالية للمراكز الثلاثة الأولى في كل مسار من مساري المشاركة: المسار الحضوري والمسار عن بُعد.',
        totalLabel: 'مجموع الجوائز', totalNote: 'إجمالي الجوائز المالية للمسارين', valueLabel: 'قيمة الجائزة', currency: 'ريال سعودي',
        tracks: { inperson: { name: 'المسار الحضوري' }, remote: { name: 'المسار عن بُعد' } },
        places: ['المركز الأول', 'المركز الثاني', 'المركز الثالث'],
        notes: ['تُقيَّم الأعمال في المسارين بالمعايير نفسها', 'تُمنح شهادات مشاركة للمشاركين'],
      },
      outputs: {
        eyebrow: 'مخرجات المعسكر', title: 'مصنع محتوى رقمي للمدينة',
        lead: 'تنتهي الرحلة بأعمال حقيقية قابلة للنشر، تجمع بين السرد القصصي البصري والذكاء الاصطناعي والحملات الموجّهة.',
        items: [
          { value: '30–40', label: 'فيلمًا قصيرًا', desc: 'أعمال بصرية قابلة للنشر المباشر تروي قصة المدينة.' },
          { value: '4', label: 'حملات رقمية', desc: 'حملات متكاملة وموجّهة لفئات مستهدفة واضحة.' },
          { value: 'AI', label: 'محتوى معزّز', desc: 'من توليد الفكرة وكتابة السيناريو إلى التحسين والتحليل.' },
          { value: '∞', label: 'مكتبة محتوى', desc: 'أصول ونماذج أعمال يمكن للجهات تطويرها والاستفادة منها.' },
        ],
      },
      partners: {
        eyebrow: 'الجهات المسؤولة', title: 'الجهة المالكة والمنفّذة',
        lead: 'أمانة منطقة المدينة المنورة هي الجهة المالكة لمعسكر تَبصَّر، وكيوبكس هي الجهة المنفّذة.',
        owner: { tag: 'الجهة المالكة', name: 'أمانة منطقة المدينة المنورة', sub: 'MADINAH REGIONAL MUNICIPALITY', desc: 'الجهة المالكة لمعسكر تَبصَّر، وتشرف على إبراز تحوّل المدينة المنورة وجودة الحياة فيها، وتمكين المواهب من رواية قصتها بصريًا.', foot: 'ملكية وإشراف', footCode: 'OWNER' },
        executor: { tag: 'الجهة المنفّذة', name: 'كيوبكس', sub: 'CUBEX', desc: 'الجهة المنفّذة لمعسكر تَبصَّر، تتولى تنفيذ تجربة المعسكر وأنشطته، وتدعم المشاركين في تحويل أفكارهم إلى محتوى بصري قابل للنشر.', foot: 'تنفيذ وتشغيل', footCode: 'EXECUTION' },
      },
      sponsors: {
        eyebrow: 'الرعاة', title: 'شركاء يصنعون الأثر معنا',
        lead: 'في تَبصَّر، الرعاة شركاء في تمكين المواهب وبناء الصورة الذهنية الحديثة للمدينة من خلال محتوى حقيقي قابل للانتشار.'
      },
      cta: {
        eyebrow: 'انتهى التسجيل', title: 'شكرًا لكل من انضمّ إلى تَبصَّر',
        text: 'انتهى التسجيل في معسكر تَبصَّر، وانتهى تسليم الفيديوهات في المسارين الحضوري وعن بُعد. شكرًا لكل المواهب التي شاركت في رواية حكاية المدينة المنورة. الأعمال الآن في مرحلة التقييم، ويُعلن موعد حفل عرض الأعمال والتكريم لاحقًا.',
      },
    },
    remote: {
      title: 'تَبصَّر عن بُعد | انتهى التسجيل وتسليم الفيديوهات',
      breadcrumbCamp: 'معسكر تَبصَّر', breadcrumbRemote: 'عن بُعد',
      heroTitle: 'من لقطات المدينة…', heroAccent: 'إلى إبداعك.', heroText: 'في المسار عن بُعد شاركت الفرق من منازلها دون حضور فعلي، وصنعت من الصور واللقطات الخام للمدينة المنورة فيديوهات تروي حكايتها. انتهى التسجيل وتسليم الفيديوهات، والأعمال الآن في مرحلة التقييم.', badge: 'تَبصَّر عن بُعد',
      step1: '١', step2: '٢',
      libraryEyebrow: 'المواد الخام للجميع', libraryTitle: 'حمّل لقطات المدينة', libraryText: 'مجلد Drive واحد لكل المسارات. اختر منه اللقطات التي تخدم فكرتك.',
      openFolder: 'فتح مجلد الفيديوهات', folderSoon: 'يظهر الرابط هنا فور تجهيز المواد.',
      submitTitle: 'تسليم فيديو الفريق', submitText: 'سلّم كل فريق فيديو واحدًا عبر الموقع باسم الفريق ومساره.',
      uploadOpen: 'باب تسليم الفيديوهات مفتوح الآن', uploadButton: 'التسليم في هذا المسار', uploadButtonShort: 'تسليم',
      howToTitle: 'طريقة التسليم في ثلاث خطوات',
      howToSteps: [
        'تكوين الفريق، مع التأكد من أن كل عضو مسجّل في الموقع برقم جواله.',
        'فتح صفحة تسليم الفيديو، وتسجيل الفريق باسمه ومساره وأرقام جوالات أعضائه، ثم اختيار ملف الفيديو.',
        'انتظار اكتمال الرفع حتى يظهر الإيصال وكود الفريق، والاحتفاظ بالكود لاستبدال الفيديو عند الحاجة.',
      ],
      howToNote: 'فيديو واحد لكل فريق بصيغة MP4 أو MOV. ظهور الإيصال بكود الفريق هو تأكيد الاستلام، ولا يرى ملفكم أحد سوى المنظّمين.',
      uploadClosed: 'انتهى التسجيل وتسليم الفيديوهات', uploadClosedButton: 'انتهى التسليم',
      uploadClosedNote: 'لا يمكن تسجيل فريق أو رفع أي فيديو أو إرساله. الأعمال الآن في مرحلة التقييم، ويُعلن موعد حفل عرض الأعمال والتكريم لاحقًا.',
      tracks: {
        destination: { title: 'الوجهة وتجربة الزائر', description: 'احكِ تجربة اكتشاف المدينة.' },
        life: { title: 'جودة الحياة', description: 'أبرز تفاصيل الحياة وتحوّلها.' },
        investment: { title: 'الاستثمار والفرص', description: 'قدّم فرص المدينة وإمكاناتها.' },
        identity: { title: 'الهوية والسردية', description: 'اروي روح المكان وقصص الناس.' },
      },
    },
    submit: SUBMIT_COPY.ar,
    phone: {
      chooseCountry: 'اختر رمز الدولة',
      search: 'ابحث باسم الدولة أو رمزها، مثل مصر أو +20',
      noResults: 'لا توجد دولة بهذا الاسم',
      common: 'الأكثر استخدامًا',
      all: 'كل الدول',
      placeholder: 'رقم الجوال',
    },
    register: {
      brandBig: 'معسكر تَبصَّر', brandSmall: 'TABSUR · INSIGHT', back: 'الصفحة الرئيسية',
      eyebrow: 'معسكر تَبصَّر · دفعة 2026',
      title: 'انتهى التسجيل',
      text: 'انتهى التسجيل في معسكر تَبصَّر للمشاركين والرعاة، وانتهى تسليم الفيديوهات. الأعمال الآن في مرحلة التقييم، وشكرًا لكل من سجّل وشارك معنا.',
      registeredNote: 'طلبات التسجيل السابقة محفوظة، ولا يلزم أصحابها أي إجراء إضافي.',
      home: 'العودة للرئيسية',
      footer: '© 2026 تَبصَّر · حيث تلتقي العدسة بالتاريخ · بشراكة أمانة المدينة المنوّرة × مُكعّب',
    },
  },
  en: {
    code: 'en', dir: 'ltr', locale: 'en-US',
    toggle: { short: 'عربي', aria: 'التبديل إلى العربية' },
    nav: {
      aria: 'Main navigation', brandAria: 'Tabsur Camp', organizerAria: 'Madinah Regional Municipality — owner',
      brandBig: 'Tabsur Camp', brandSmall: 'CITY MARKETING CAMP · MADINAH',
      camp: 'The Camp', tracks: 'Tracks', remote: 'Remote', remoteBadge: 'Online', who: 'Who It’s For', days: 'Schedule',
      partners: 'Organizers', sponsors: 'Sponsors',
      themeAria: 'Dark mode', themeToLight: 'Switch to light mode', themeToDark: 'Switch to dark mode',
      submit: 'Submit Video', submitBadge: 'Ended', attach: 'Submit My Work', menu: 'Menu',
    },
    footer: {
      brandBig: 'Tabsur Camp', brandSmall: 'TABSUR · INSIGHT', rights: '© 2026 Tabsur · All rights reserved', contact: 'Contact us',
      tagline: 'We tell the story of transformation as people lived it.',
      desc: 'An intensive production camp that re-presents Madinah visually, blending city marketing, AI, and content creation.',
      discover: 'Discover', about: 'About the Camp', tracks: 'Challenge Tracks', remote: 'Remote Track', timeline: 'The Journey', outputs: 'Outputs',
      contactTitle: 'Contact', location: 'Madinah · KSA', admin: 'Admin Panel',
    },
    home: {
      hero: {
        title: 'Tabsur', sub: 'We tell the story of transformation as people lived it.',
        desc: 'An intensive production experience that rediscovers Madinah and tells the story of its transformation visually, as people lived it, blending AI and content creation.',
        about: 'Discover the Idea', remote: 'Remote Track', remoteArrow: '→',
        facts: ['Madinah · Saudi Arabia', '4 intensive days', '100 target talents', 'Publish-ready outputs'],
        scroll: 'Scroll down',
      },
      about: {
        stats: ['Intensive days', 'Target participants', 'Hands-on practice', 'Challenge tracks'],
        alt: 'A public square in Madinah', tag: 'About the Camp', title: 'From showing places to telling a city’s experience',
        text: 'Tabsur doesn’t just promote the city. It rediscovers it, understands its transformation, and tells its story visually as people lived it, with publish-ready content that highlights urban and human progress.',
      },
      pillars: {
        eyebrow: 'Tracks', title: 'Challenge Tracks',
        lead: 'Four angles that tell the city’s transformation. Each team picks a track to build its production work on, ensuring full coverage of the urban and human story.',
        prev: 'Previous', next: 'Next', prevGlyph: '←', nextGlyph: '→',
        items: [
          { num: 'TRACK / 01', title: 'Destination & Visitor Experience', alt: 'Visitors exploring the dates market in Madinah', desc: 'Presenting the city as a destination rich in religious, cultural, and tourism experiences, and encouraging visitors to discover its routes and local spots.' },
          { num: 'TRACK / 02', title: 'Quality of Life', alt: 'Public spaces and smart mobility in the city', desc: 'Telling the story of evolving public spaces, services, mobility, and smart solutions, and showing their impact on people’s daily experience in the city.' },
          { num: 'TRACK / 03', title: 'Investment & Opportunities', alt: 'A business meeting in a commercial plaza', desc: 'Showing the city as a promising environment for the private sector and entrepreneurs, and highlighting opportunities in tourism, hospitality, public spaces, and partnerships.' },
          { num: 'TRACK / 04', title: 'Identity & Narrative', alt: 'A heritage gathering and city storytelling session', desc: 'Connecting modern development with the city’s spirit and visual memory, and telling the stories of its residents and visitors in a way that preserves its authenticity and renews its image.' },
        ],
      },
      who: {
        eyebrow: 'Who It’s For', title: 'For content creators, marketers, and AI specialists',
        lead: 'We’re looking for talents who can turn the city into a story: video, writing, design, marketing, or generative AI tools.',
        cards: [
          { title: 'Content Creator', desc: 'You turn everyday stories and experiences into visual content that’s ready to publish and spread.' },
          { title: 'AI Specialist', desc: 'You use AI to generate ideas, write scripts, and enhance production.' },
          { title: 'City Marketer', desc: 'You understand how a brand image is built and know how to translate a city’s experience into a clear message.' },
          { title: 'Designer', desc: 'You build visual identities and design messages that reflect the city’s spirit and transformation.' },
        ],
      },
      timeline: {
        eyebrow: 'Participant Journey', title: 'From Understanding to Launch',
        lead: 'An intensive journey that blends learning with practice, ending with publish-ready content that serves the city’s image and visitor experience.',
        days: [
          { time: 'DAY 01 — Understanding', day: 'DAY 01', title: 'City Marketing & Urban Storytelling', items: ['What makes Madinah unique', 'Understanding urban and human transformation', 'Forming teams and choosing tracks'] },
          { time: 'DAY 02 — Discovery', day: 'DAY 02', title: 'Ideas & New Angles', items: ['Using AI to generate ideas', 'Audience and message analysis', 'Developing publish-ready content angles'] },
          { time: 'DAY 03 — Production', day: 'DAY 03', title: 'From Script to Prototype', items: ['Scriptwriting and story building', 'Filming, design, and editing', 'Enhancing outputs with AI'] },
          { time: 'DAY 04 — In-Person Wrap-Up', day: 'DAY 04', title: 'In-Person Wrap-Up & Completion Phase', items: ['Final in-person day, with a progress review for every team', 'Teams keep working remotely until the submission deadline: 28 November', 'The showcase and awards ceremony date will be announced later'] },
        ],
      },
      prizes: {
        eyebrow: 'Prizes', title: 'Tabsur Camp prizes',
        lead: 'Cash prizes are awarded to the top three places in each of the two participation tracks: the in-person track and the remote track.',
        totalLabel: 'Prize pool', totalNote: 'Total cash prizes across both tracks', valueLabel: 'Prize value', currency: 'Saudi riyals',
        tracks: { inperson: { name: 'In-person track' }, remote: { name: 'Remote track' } },
        places: ['First place', 'Second place', 'Third place'],
        notes: ['Entries in both tracks are judged by the same criteria', 'Participants receive certificates of participation'],
      },
      outputs: {
        eyebrow: 'Camp Outputs', title: 'A digital content factory for the city',
        lead: 'The journey ends with real, publish-ready work that brings together visual storytelling, AI, and targeted campaigns.',
        items: [
          { value: '30–40', label: 'Short films', desc: 'Visual work ready for direct publishing that tells the city’s story.' },
          { value: '4', label: 'Digital campaigns', desc: 'Integrated campaigns aimed at clearly defined audiences.' },
          { value: 'AI', label: 'Enhanced content', desc: 'From idea generation and scriptwriting to enhancement and analysis.' },
          { value: '∞', label: 'Content library', desc: 'Assets and work samples that organizations can develop and build on.' },
        ],
      },
      partners: {
        eyebrow: 'Organizers', title: 'Owner & Executing Partner',
        lead: 'Madinah Regional Municipality owns Tabsur Camp, and CubeX is the executing partner.',
        owner: { tag: 'Owner', name: 'Madinah Regional Municipality', sub: 'MADINAH REGIONAL MUNICIPALITY', desc: 'The owner of Tabsur Camp, overseeing efforts to highlight Madinah’s transformation and quality of life, and empowering talents to tell its story visually.', foot: 'Ownership & oversight', footCode: 'OWNER' },
        executor: { tag: 'Executing Partner', name: 'CubeX', sub: 'CUBEX', desc: 'The executing partner of Tabsur Camp, running the camp experience and its activities, and supporting participants in turning their ideas into publish-ready visual content.', foot: 'Execution & operations', footCode: 'EXECUTION' },
      },
      sponsors: {
        eyebrow: 'Sponsors', title: 'Partners who create impact with us',
        lead: 'At Tabsur, sponsors are partners in empowering talents and building a modern image of the city through real, shareable content.'
      },
      cta: {
        eyebrow: 'Registration has ended', title: 'Thank you to everyone who joined Tabsur',
        text: 'Registration for Tabsur Camp has ended, and video submissions have closed for both the in-person and remote tracks. Thank you to every talent who helped tell Madinah’s story. The work is now being evaluated; the showcase and awards ceremony date will be announced later.',
      },
    },
    remote: {
      title: 'Tabsur Remote | Registration and submissions have ended',
      breadcrumbCamp: 'Tabsur Camp', breadcrumbRemote: 'Remote',
      heroTitle: 'From city footage…', heroAccent: 'to your creation.', heroText: 'In the remote track, teams took part from home with no in-person attendance, turning raw photos and footage of Madinah into videos that tell its story. Registration and video submissions have ended, and the work is now being evaluated.', badge: 'Tabsur Remote',
      step1: '1', step2: '2',
      libraryEyebrow: 'Raw footage for everyone', libraryTitle: 'Download city footage', libraryText: 'One Drive folder for all tracks. Pick the shots that serve your idea.',
      openFolder: 'Open video folder', folderSoon: 'The link will appear here once the material is ready.',
      submitTitle: 'Submit your team video', submitText: 'Each team handed in one video through the website, under its name and track.',
      uploadOpen: 'Video submissions are open now', uploadButton: 'Submit in this track', uploadButtonShort: 'Submit',
      howToTitle: 'How to submit in three steps',
      howToSteps: [
        'Form your team and make sure every member is registered on the website with their mobile number.',
        'Open the Submit Video page, register the team with its name, track and members’ mobile numbers, then choose the video file.',
        'Wait for the upload to finish until the receipt and team code appear, and keep the code to replace the video if needed.',
      ],
      howToNote: 'One video per team, as MP4 or MOV. The receipt with your team code confirms we received it, and nobody but the organizers can see your file.',
      uploadClosed: 'Registration and video submissions have ended', uploadClosedButton: 'Submissions ended',
      uploadClosedNote: 'No team can be registered and no video can be uploaded or sent. The work is now being evaluated; the showcase and awards ceremony date will be announced later.',
      tracks: {
        destination: { title: 'Destination & Visitor Experience', description: 'Tell the experience of discovering the city.' },
        life: { title: 'Quality of Life', description: 'Highlight the details of life and its transformation.' },
        investment: { title: 'Investment & Opportunities', description: 'Present the city’s opportunities and potential.' },
        identity: { title: 'Identity & Narrative', description: 'Tell the spirit of the place and the stories of its people.' },
      },
    },
    submit: SUBMIT_COPY.en,
    phone: {
      chooseCountry: 'Choose country code',
      search: 'Search by country name or code, e.g. Egypt or +20',
      noResults: 'No country matches that search',
      common: 'Most used',
      all: 'All countries',
      placeholder: 'Mobile number',
    },
    register: {
      brandBig: 'Tabsur Camp', brandSmall: 'TABSUR · INSIGHT', back: 'Home',
      eyebrow: 'TABSUR CAMP · 2026 COHORT',
      title: 'Registration has ended',
      text: 'Registration for Tabsur Camp has ended for participants and sponsors, and video submissions have closed. The work is now being evaluated. Thank you to everyone who registered and took part.',
      registeredNote: 'Earlier registrations are saved, and nothing more is needed from those who registered.',
      home: 'Back to Home',
      footer: '© 2026 Tabsur · Where the lens meets history · In partnership with Madinah Municipality × CubeX',
    },
  },
}
