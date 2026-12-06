import { teachers } from './teachers/examples';

const field = (label, initial, kind = 'text') => ({ label, initial, kind });
export const homeFields = {
  brandName: field('Site name', 'OnlineOja'), brandLogo: field('Logo image', '', 'image'), aboutLine: field('Hero introduction', 'Manipur first'),
  heroTitle: field('Slide 1 heading', 'Find your teacher.'), heroPhoto: field('Slide 1 photo', '/images/onlineoja-hero.jpg', 'image'),
  heroPhotoMobile: field('Slide 1 phone photo', '', 'image'), heroAlt: field('Slide 1 photo description', 'A teacher at her desk'),
  requestTitle: field('Slide 2 heading', 'Make time to learn.'), requestPhoto: field('Slide 2 photo', '/images/onlineoja-teachers.jpg', 'image'),
  requestAction: field('Slide 2 button', 'Request a lesson'),
  teachTitle: field('Slide 3 heading', 'Teach what you love.'), teachPhoto: field('Slide 3 photo', '/images/onlineoja-hero.jpg', 'image'),
  teachAction: field('Slide 3 button', 'Teach with us'), searchPlaceholder: field('Teacher search placeholder', 'Search teachers or subjects'),
  searchAction: field('Search button', 'Search'), exploreTitle: field('Directory heading', 'Explore teachers'),
  exploreNote: field('Directory introduction', 'Browse by subject, teaching language, or lesson format.'),
  exploreNav: field('Explore navigation', 'Explore'), requestsNav: field('Requests navigation', 'Requests'),
  teachNav: field('Teach navigation', 'Teach'), guideNav: field('Guide navigation', 'Guide'),
  accountNav: field('Account navigation', 'Account'), signInLabel: field('Sign-in label', 'Sign in'),
  companyName: field('Footer company credit', ''), companyUrl: field('Company website URL', '', 'url'),
  copyrightName: field('Copyright owner', 'OnlineOja')
};

export const kitFields = {
  kitNav: field('Teaching Kits navigation', 'Teaching Kits'),
  kitTitle: field('Kits page heading', 'Set up your teaching space'),
  kitIntro: field('Kits page introduction', 'Three setups for the way you teach.'),
  kitAction: field('Kit enquiry label', 'Ask about this kit'),
  kitSupportEmail: field('Public kit enquiries email', ''),
  kitSetupTitle: field('Installation heading', 'Setup help available'),
  kitSetup: field('Installation description', 'We’ll check your device and help you run a practice class.', 'long'),
  teachingToolsTitle: field('Teaching tools dashboard heading', 'Teaching tools'),
  pdfTitle: field('Materials card heading', 'PDF & lesson materials'),
  pdfIntro: field('Materials card introduction', 'Create, brand, watermark and share teaching materials.'),
  reportTitle: field('Weekly progress card heading', 'Weekly progress')
};

for (const [index, title, description, setup] of [
  [1, 'DK1 · Phone Classroom', 'Teach with the phone you already have.', 'Mount the phone, connect the mic, position the light and run a practice class.'],
  [2, 'DK2 · Pro Classroom', 'Set up a dedicated space for clear video and sound.', 'Connect the webcam and microphone to your computer and check your sound in OnlineOja.'],
  [3, 'DK3 · Teaching Studio', 'Teach with an overhead view for handwriting and demonstrations.', 'Connect the mixer and overhead camera, then test sound, camera switching and PDF sharing.']
]) {
  Object.assign(kitFields, {
    ['kit' + index + 'Title']: field('DK' + index + ' title', title),
    ['kit' + index + 'Photo']: field('DK' + index + ' photo', '', 'image'),
    ['kit' + index + 'Description']: field('DK' + index + ' description', description, 'long'),
    ['kit' + index + 'Setup']: field('DK' + index + ' setup instructions', setup, 'long')
  });
}

export const guideFields = {
  guideTitle: field('Guide page title', 'Learning, made easier.'),
  guideIntro: field('Guide introduction', 'OnlineOja helps families find teachers, book online lessons and join class from a phone, tablet or computer.', 'long'),
  guideFamily: field('Family guide', 'Browse teachers by subject, language and format. Open a profile to see the schedule and pricing.\nFor a younger learner, accept the invitation using the guardian email shared with the teacher.\nOpen My classroom and tap Join class when your teacher starts.', 'long'),
  guideTeacher: field('Teacher guide', 'Set up your profile with your subjects, languages, rates and teaching hours.\nOpen your class and invite guardians. They can confirm a seat with their email.\nTap Start class, turn on your mic and camera, and share the lesson PDF.', 'long'),
  guideDevices: field('Audio and video guide', 'Choose a quiet room and test your mic.\nPlace the camera at eye level with light on your face.\nOn a weak connection, turn off the camera and keep teaching with audio and the PDF.', 'long'),
  guideInstall: field('Install guide', 'Android · Open the browser menu and choose Install app or Add to Home screen.\niPhone or iPad · In Safari, tap Share, then Add to Home Screen.', 'long')
};

function teacherFields(teacher) {
  const key = 'teacher.' + teacher.slug + '.';
  return Object.fromEntries([
    ['name', 'Display name', 'text'], ['title', 'Lesson title', 'text'], ['subject', 'Subject', 'text'],
    ['level', 'Level', 'text'], ['summary', 'Directory description', 'long'], ['bio', 'Biography', 'long'],
    ['lesson', 'Lesson description', 'long'], ['cadence', 'Schedule text', 'text'], ['photo', 'Portrait', 'image']
  ].map(([property, label, kind]) => [key + property, field(label, teacher[property] || '', kind)]));
}
export { teacherFields };
export const exampleFields = Object.assign({}, ...teachers.map(teacherFields));
export const publicFields = { ...homeFields, ...kitFields, ...guideFields, ...exampleFields };

export function publicImage(value) {
  if (typeof value !== 'string' || value.length > 256) return '';
  if (/^\/images\/[a-z0-9][a-z0-9-]*\.(?:png|jpe?g|webp)$/i.test(value)) return value;
  const upload = /^upload:([a-f0-9-]{36}\/(?:[a-f0-9-]{36})\.(?:png|jpg|webp))$/i.exec(value);
  return upload ? 'https://bfttlkapphmachpdrodg.supabase.co/storage/v1/object/public/site-media/' + upload[1] : '';
}

export function companyLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function displayTeacher(teacher, values) {
  const entries = Object.keys(teacherFields(teacher)).flatMap(key =>
    typeof values[key] === 'string' ? [[key.split('.').at(-1), values[key]]] : []
  );
  return { ...teacher, ...Object.fromEntries(entries) };
}
