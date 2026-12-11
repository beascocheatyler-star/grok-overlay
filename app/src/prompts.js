// Study-help prompt templates for the Canvas panel. Kept in sync with docs/PROMPTS.md.
// These are tutoring prompts on purpose: they help Tyler learn the material and improve
// his own work rather than producing answers to hand in.
window.STUDY_PROMPTS = {
  explain: (a) => "Here is a Canvas assignment from one of my courses. Explain what it is asking, the key concepts I need to understand, and any terms I might not know. Do not solve it for me.\n\n" + a,
  outline: (a) => "Here is a Canvas assignment. Help me plan my approach: break it into steps, list what I should review first, point out common mistakes, and estimate how long each step takes. Give guidance and questions for me to work through, not finished answers.\n\n" + a,
  quiz: (a) => "Here is a Canvas assignment. Quiz me on the concepts behind it: ask me one question at a time, starting easy and getting harder, wait for my answer, then tell me what I got right or wrong and why. Use practice problems that are similar to, but not the same as, the assignment's own questions.\n\n" + a,
  review: (a, draft) => "Here is a Canvas assignment and MY OWN draft. Review my draft against the assignment and rubric: what's strong, what's missing or wrong, and specific ways I can improve it. Point to the parts that need work and explain why, but don't rewrite it for me.\n\n" + a + "\n\n--- MY DRAFT ---\n" + draft,
};
