import { norm } from './norm.ts';
/** Everyday words for the sectors, Arabic and English, on top of the sector names themselves. Values: sub-sector slug, or #sector slug. */
const SAY: Record<string, string> = {
  '#tech': 'تكنولوجيا|التقنية|تقنيه|tech|technology', software: 'برمجيات|برمجه|سوفت وير|software', ai: 'ذكاء اصطناعي|ai|artificial intelligence', telecom: 'اتصالات|telecom', 'it-services': 'تكنولوجيا معلومات|it|it services', cloud: 'كلاود|cloud', ecommerce: 'تجاره الكترونيه|e commerce|ecommerce', games: 'العاب|games',
  '#construction': 'مقاولات وعقارات|construction and real estate', contracting: 'مقاولات|مقاولات عامه|بناء|تشييد|contracting|construction', 'real-estate': 'عقارات|عقاريه|تطوير عقاري|real estate', cement: 'اسمنت|cement', steel: 'حديد|حديد وصلب|steel', 'building-materials': 'مواد بناء|building materials',
  '#health': 'طبيه|طب|القطاع الطبي|رعايه صحيه|صحه|health care|healthcare|medical', pharma: 'ادويه|دواء|فارما|pharma|pharmaceutical|pharmaceuticals', hospitals: 'مستشفيات|hospitals', labs: 'معامل|معامل تحاليل|labs', pharmacies: 'صيدليات|pharmacies', 'medical-supplies': 'مستلزمات طبيه|اجهزه طبيه|medical devices',
  '#finance': 'ماليه|خدمات ماليه|قطاع مالي|finance|financial services', banks: 'بنوك|بنك|مصارف|banks', insurance: 'تامين|insurance', investment: 'استثمار|investment', fintech: 'فينتك|تكنولوجيا ماليه|fintech', forex: 'فوركس|تداول|تداول عملات|forex|fx', crypto: 'كريبتو|عملات رقميه|crypto', payments: 'مدفوعات|دفع الكتروني|payments', brokerage: 'وساطه|وساطه ماليه|brokerage', exchange: 'صرافه|exchange',
  '#industry': 'صناعه|صناعيه|مصانع|manufacturing|factories', food: 'اغذيه|غذائيه|صناعات غذائيه|food', dairy: 'البان|dairy', beverages: 'مشروبات|beverages', textiles: 'ملابس|نسيج|منسوجات|textiles', chemicals: 'كيماويات|chemicals', automotive: 'سيارات|cars|automotive', plastics: 'بلاستيك|plastics', poultry: 'دواجن|فراخ|poultry', cosmetics: 'تجميل|مستحضرات تجميل|cosmetics', paper: 'ورق|paper',
  '#energy': 'طاقه|energy', 'oil-gas': 'بترول|نفط|غاز|بترول وغاز|oil|oil and gas', electricity: 'كهرباء|electricity', solar: 'طاقه شمسيه|solar', wind: 'طاقه رياح|wind', renewables: 'طاقه متجدده|renewable energy', mining: 'تعدين|معادن|mining', 'fuel-stations': 'بنزينات|محطات وقود|fuel stations',
  '#transport': 'نقل|لوجستيات|logistics|transport', freight: 'شحن|شحن ولوجستيات|shipping and logistics|freight', airlines: 'طيران|خطوط جويه|airlines', shipping: 'نقل بحري|shipping', delivery: 'توصيل|delivery', post: 'بريد|post',
  '#retail': 'تجاره|تجزئه|retail', supermarkets: 'سوبر ماركت|هايبر ماركت|سوبرماركت|supermarkets', wholesale: 'جمله|توزيع|wholesale', fashion: 'محلات ملابس|fashion',
  '#education': 'تعليم|تعليميه|education', universities: 'جامعات|جامعه|كليات|universities', schools: 'مدارس|schools', languages: 'مراكز لغات|language schools',
  '#tourism': 'سياحه وفنادق|tourism', hotels: 'فنادق|منتجعات|hotels', restaurants: 'مطاعم|restaurants', 'fast-food': 'وجبات سريعه|fast food', cafes: 'كافيهات|cafes|coffee', travel: 'سياحه|سفر|travel',
  '#media': 'اعلام|media', advertising: 'اعلان|دعايه|advertising', '#hr': 'موارد بشريه وتوظيف|hr and recruitment', recruitment: 'توظيف|recruitment|staffing', hr: 'موارد بشريه|hr', outsourcing: 'تعهيد|اوت سورسينج|outsourcing|bpo', 'customer-service': 'خدمه عملاء|كول سنتر|call center|call centers|customer service|customer support', 'remote-work': 'عمل عن بعد|شغل عن بعد|remote',
  agriculture: 'زراعه|زراعيه|agriculture', consulting: 'استشارات|consulting', security: 'امن وحراسه|امن|security', waste: 'مخلفات|تدوير|waste|recycling',
};
export function sectorWords(subs: { slug: string; name_ar: string; name_en: string }[], industries: { slug: string; name_ar: string; name_en: string }[]): Map<string, string> {
  const m = new Map<string, string>();
  const put = (w: string, v: string) => { const k = norm(w); if (k && !m.has(k)) m.set(k, v); };
  for (const [v, w] of Object.entries(SAY)) for (const x of w.split('|')) put(x, v);
  for (const s of subs) { put(s.name_en, s.slug); put(s.name_ar, s.slug); put(s.name_ar.replace(/^(شركات|مصانع|متاجر|مراكز|محطات) /, ''), s.slug); }
  for (const s of industries) { put(s.name_ar, '#' + s.slug); put(s.name_en, '#' + s.slug); }
  return m;
}
