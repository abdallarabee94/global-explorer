/** The person's own six kinds of work. A job joins them by its title; its text can then add a second one, and the sentence that did so is kept. */
import type { Named3 } from './jobtext.ts';

export const FOCUS: Named3[] = [['it', 'دعم فني IT', 'IT support'], ['workspace', 'إدارة Google Workspace', 'Google Workspace admin'], ['domain', 'دومين وDNS', 'Domains and DNS'], ['hosting', 'استضافة مواقع', 'Web hosting'], ['cloud', 'دعم سحابي', 'Cloud support'], ['customer', 'خدمة عملاء', 'Customer support']];
export const FOCUS_KEYS = FOCUS.map((x) => x[0]);

const clean = (s: string) => s.toLowerCase().replace(/[_/|,;:()[\]–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Work that uses the same words for something else: care, repairs, shops, selling, and building software. */
const OTHER_WORK = /\b(direct support|family support|peer support|housing support|life support|clinical|patient|nurs\w*|behavio\w*|therap\w*|medical (support|assistant)|pharmac\w*|surg\w*|caregiver|classroom|student (support|services|success)|learning support|teach\w*|tutor|decision support|avionics|aircraft|mechanic\w*|electrical|hvac|plumb\w*|marine|vehicle|automotive|elevator|forklift|warehouse|driver|barista|cashier|store|retail|shop|restaurant|kitchen|cook|hotel|front desk|housekeep\w*|spa|salon|bank teller|teller)\b/;
const BUILDER = /\b(software (engineer|developer)|developer|data (scientist|engineer|analyst)|machine learning|designer|product (manager|owner|marketing|designer)|researcher|counsel|recruiter|account executive|sales (executive|manager|representative|engineer|director|development)|solutions? (architect|engineer)|architect|accountant|controller|auditor|marketing|copywriter|writer|vp|vice president|chief|general manager)\b/;
const IT = [
  /\b(it|information technology|ict) (and \w+ )?(support|help ?desk|service ?desk|service|services|technician|specialist|admin\w*|officer|analyst|operations|ops|coordinator|assistant|engineer|executive|associate|agent|generalist|manager|supervisor|lead|intern|infrastructure|field|desktop|onsite|site|end user|systems?)\b/,
  /\b(technical|tech|product|application|applications|app|software|desktop|deskside|end ?user|hardware|platform|saas|systems?|network|workplace|site|is|tech ?ops|(1st|2nd|3rd|first|second|third) (level|line)|level [123]|tier [123]|l[123]|t[123]) support\b/, /\b(help ?desk|service ?desk|deskside|technical (customer )?(assistance|care|success)|technical helpdesk)\b/, /\bsupport (engineer\w*|technician|analyst)\b/,
  /\b(systems?|network|windows|linux|server|infrastructure|endpoint|active directory|intune) (admin\w*|technician|support\w*)\b/, /\b(sysadmin|sys admin|noc (engineer|technician|analyst|operator|specialist)|network operations cent(er|re)|data ?cent(er|re) (technician|operator|operations technician|support))\b/, /دعم فني|دعم تقني|هيلب ديسك|مسؤول (نظم|انظمه|أنظمة|شبكات)|(اخصائي|أخصائي|فني) (تكنولوجيا|تقنية|تقنيه|نظم|it)/,
];
const WORKSPACE = [/\b(google workspace|g ?suite|google apps|google admin)\b/], OFFICE = /\b(microsoft 365|m ?365|office 365|o ?365|exchange online|modern workplace|intune)\b/;
const WORKSPACE_JOB = /\b(admin\w*|engineer|specialist|support|technician|consultant|analyst|manager|expert|deployment|migration)\b/, OFFICE_JOB = /\b(admin\w*|engineer|specialist|support|technician|analyst)\b/;
const DOMAIN = [/\b(domain names?|domains? (registr\w*|support|specialist|operations|abuse|portfolio|services|admin\w*|management|investor|broker)|domain registr\w*|registrar (support|operations|liaison)|dns)\b/, /دومين|نطاقات/];
const HOSTING = [/\b(web ?hosting|hosting (support|specialist|admin\w*|technician|operations|advis\w*|consultant|expert|engineer|manager)|cpanel|plesk|whmcs?|wordpress (support|technician|specialist|admin\w*|expert|engineer)|website support|web support)\b|\bsupport\b.*\bhosting\b/, /استضاف/];
const CLOUD = [/\bcloud (technical |customer |infrastructure |platform |systems? )?(support|operations|ops|admin\w*|technician|specialist|help ?desk|services? (engineer|specialist|support|analyst|technician)|analyst|associate|operator|sysadmin)\b/, /\b(support|help ?desk|service ?desk|administrator|technician)\b.*\bcloud\b/, /\b(aws|azure|gcp|google cloud) (cloud )?(support|admin\w*|operations|technician|specialist)\b/, /\b(support|administrator|technician)\b.*\b(aws|azure|gcp)\b/, /دعم سحابي|سحابه/];
const CUSTOMER = [
  /\b(customer|client|consumer|member|user|player|gamer|merchant|partner|seller|guest|subscriber|cardholder|trader|community)s? (technical )?(support|services?|care|happiness|experience|relations|assistance|help|onboarding|advocacy|operations|enquir\w*|inquir\w*)\b/, /\bcustomer (advocate|advis\w*|agent|assistant|representative|specialist|associate|champion|expert|hero|consultant)\b/, /\b(customer|client) success\b/,
  /\b(call|contact) cent(er|re)\b/, /\b(live ?chat|chat support|email support|phone support|telephone (agent|operator|advisor)|inbound (calls?|customer|enquir\w*|support|contact|agent|advis\w*|representative|voice|team)|bilingual support|multilingual support|trust and safety support)\b/, /خدمه العملاء|خدمة العملاء|خدمه عملاء|خدمة عملاء|دعم العملاء|دعم عملاء|كول سنتر|رعايه العملاء|رعاية العملاء|علاقات العملاء/,
];
/** "Support specialist" with nothing before it is customer support; "IT support specialist" is not. */
const PLAIN = /^((senior|sr|junior|jr|lead|head|remote|virtual|global|regional|core|general|entry level|graduate|part time|full time|weekend|night|evening|associate|tier [123]|l[123]|payments?|billing|account|kyc|trading|crypto|app|game|gaming|order|booking|saas|digital|enterprise|b2[bc]|travel|brokerage|services|customer portal|bilingual|multilingual|native|fluent|speaking|with|and|arabic|english|french|german|italian|spanish|turkish|dutch|portuguese|hebrew|urdu|hindi|russian|polish) )*support (specialist|representative|rep|agent|associate|advis\w*|officer|executive|professional|coordinator|consultant|expert|team|lead|manager|supervisor|assistant|hero)\b/;
/** "Support" words that mean selling or office help when they stand with these. */
const NOT_CUSTOMER = /\b((sales|business|administrative|admin|executive|marketing|finance|financial|accounting|legal|hr|people|payroll|procurement|project|program(me)?|logistics|supply|production|manufacturing|event|research|training|creative|design|data|policy|office|operations|operational|maintenance|engineering|construction|field|procedure|academic|commercial|bid|tender|order|claims|clinic|community living|employment|residential|youth|crisis|mission|flight|security|fleet) support|customer (service|support) (engineer|technician|driver|mechanic)|field service|(client|customer|merchant|partner)s? solutions|\b(sdr|bdr|business development)|customer (marketing|insights?|analytics|data|engineering|acquisition|education|growth|reference)|user (experience|research\w*|interface|acquisition|operations)|guest (house|room|service agent|services? (agent|manager|associate))|partner (marketing|sales|operations)|community (relations|manager|services?|care|support)|event)\b/;

/** What the title alone says. */
export function focusTitle(title: string): string[] {
  const t = clean(title), hit = (l: RegExp[]) => l.some((r) => r.test(t)), out: string[] = [], care = OTHER_WORK.test(t), build = BUILDER.test(t);
  if (!care) {
    if (hit(IT) && !/\b(rf|satellite|fire|alarm|building|audio|av|test|control|energy|power|battery|bess|manufacturing|chromatography|laborator\w*|lab|semiconductor|crane|rail|solar|wind|medical|dental) (systems? |support |engineering )?(technician|support|engineer\w*|technical)\b/.test(t) && !(build && !/\bsupport\b/.test(t)) && !/\b(sales|marketing|audit\w*|recruit\w*|project manager|business partner)\b/.test(t)) out.push('it');
    if (!out.length && OFFICE.test(t) && OFFICE_JOB.test(t) && !/\b(developer|sales|architect|project|consult\w*)\b/.test(t)) out.push('it');
    if (hit(WORKSPACE) && WORKSPACE_JOB.test(t) && !/\b(developer|sales|architect|product manager)\b/.test(t)) out.push('workspace');
    if (hit(DOMAIN) && !/\b(architect|developer|software engineer|sales|domain (lead|expert|owner))\b/.test(t)) out.push('domain');
    if (hit(HOSTING) && !/\b(sales|event|party|developer)\b/.test(t)) out.push('hosting');
    if (hit(CLOUD) && !/\b(architect|developer|sales|finance|financial|security)\b/.test(t)) out.push('cloud');
    if ((hit(CUSTOMER) || (!out.length && PLAIN.test(t))) && !build && !NOT_CUSTOMER.test(t) && !(/\b(sales|closer)\b/.test(t) && !/\b(service|support|care)\b/.test(t))) out.push('customer');
  }
  return out;
}
const TEXT: [string, RegExp, (on: string[]) => boolean][] = [
  ['workspace', /\b(google workspace|g ?suite|google admin console|gsuite)\b/i, (on) => on.includes('it') || on.includes('cloud')],
  ['domain', /\b(domain names?|domain (registration|registrar|transfers?|management|renewals?)|registrars?|dns (records?|zones?|management|configuration|settings|issues|hosting|servers?|administration|troubleshooting)|(manage|managing|configur\w*|administer\w*|troubleshoot\w*)[^.]{0,60}\bdns)\b/i, (on) => on.length > 0],
  ['hosting', /\b(web ?hosting|website hosting|shared hosting|vps hosting|managed hosting|hosting (provider|company|platform|customers|products|services|industry|environment|support)|cpanel|whmcs?|plesk|directadmin)\b/i, (on) => on.length > 0],
  ['cloud', /\b(aws|amazon web services|azure(?! ?(ad|active|entra|devops))|gcp|google cloud|cloud (infrastructure|computing))\b/i, (on) => on.includes('it')],
];
/** The site's own privacy note, not the work. */
const NOTE = /\b(personal data|privacy|gdpr|data center in|securely stored)\b/i;
const lines = (t: string) => t.split(/\n|(?<=[.!?;])\s+(?=[A-Z\u0621-\u064a])/).filter((x) => x.length > 2);
const cut = (s: string) => { s = s.trim().replace(/^[•\-–*\s]+/, ''); return s.length > 180 ? s.slice(0, 177).trimEnd() + '…' : s; };
/** The kinds of work of one job, with the advert's own sentence behind each one that did not come from the title. */
export function focusOf(title: string, text: string): { tags: string[]; said: Record<string, string> } {
  const on = focusTitle(title), said: Record<string, string> = {}; if (!on.length || !text) return { tags: on, said };
  const all = lines(text), base = [...on]; for (const [k, re, may] of TEXT) { if (on.includes(k) || !may(base)) continue; const l = all.find((x) => re.test(x) && !NOTE.test(x)); if (l) { on.push(k); said[k] = cut(l); } }
  return { tags: FOCUS_KEYS.filter((k) => on.includes(k)), said };
}
/** The kinds of work of a job read earlier, by today's rules: the title again, and the sentences kept from its text. */
export function focusAgain(title: string, had: Record<string, string> | undefined): { tags: string[]; said: Record<string, string> } {
  const on = focusTitle(title), base = [...on], said: Record<string, string> = {}; if (on.length) for (const [k, re, may] of TEXT) if (had?.[k] && !on.includes(k) && may(base) && re.test(had[k]!) && !NOTE.test(had[k]!)) { on.push(k); said[k] = had[k]!; }
  return { tags: FOCUS_KEYS.filter((k) => on.includes(k)), said };
}
