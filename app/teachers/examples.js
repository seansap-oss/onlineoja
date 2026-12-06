export const teachers = [
  {
    slug: 'rina-maths', position: 'left', name: 'Oza Rina', title: 'Class 7 Maths',
    subject: 'School', languages: ['Manipuri', 'English'], level: 'Classes 6–8',
    group: 200, individual: 450, cadence: 'Mon, Wed, Fri · 5:00 PM IST', days: ['Mon', 'Wed', 'Fri'],
    summary: 'Fractions, algebra and word problems with examples from everyday life.',
    bio: 'I help middle-school learners explain how they reached an answer. We work through one example together, then students try a similar question and share their reasoning.',
    lesson: 'Add and compare fractions, explain each step, and solve one real-world word problem.'
  },
  {
    slug: 'meena-manipuri-dance', position: 'center', name: 'Oza Meena', title: 'Manipuri Dance',
    subject: 'Arts', languages: ['Manipuri', 'Hindi'], level: 'Beginners',
    group: 350, individual: 700, cadence: 'Sat · 10:00 AM IST', days: ['Sat'],
    summary: 'Learn foundational steps and rhythm at a pace you can practise at home.',
    bio: 'I demonstrate each movement slowly, then we practise it with a short rhythm. I give feedback on posture, hand position and timing, and suggest one thing to practise between sessions.',
    lesson: 'Practise a warm-up and a short movement sequence with time for individual feedback.'
  },
  {
    slug: 'suresh-python', position: 'right', name: 'Oza Suresh', title: 'Python for Beginners',
    subject: 'Technology', languages: ['English', 'Manipuri'], level: 'Beginners',
    group: 600, individual: 1000, cadence: 'Tue, Thu · 6:30 PM IST', days: ['Tue', 'Thu'],
    summary: 'Write your first Python programs with step-by-step guidance.',
    bio: 'I use small projects to teach programming. Learners type and test code during class, and we work through mistakes together so everyone can follow what the program does.',
    lesson: 'Build a simple quiz, use a conditional, and test how the program responds to different answers.'
  }
];

export function findTeacher(slug) {
  return teachers.find(teacher => teacher.slug === slug);
}
