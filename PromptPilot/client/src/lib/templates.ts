import { extractVariables } from "./format";

export type Template = {
  id: string; title: string; category: string;
  /** One line shown in lists. */
  summary: string;
  /** When and why to use it. */
  description: string;
  body: string; tags: string[];
  /** Short example situations. */
  examples: string[];
};

export const TEMPLATE_CATEGORIES = [
  "Software Development", "Code Review", "Debugging", "Research", "Academic Writing", "Learning & Tutoring",
  "Data Analysis", "Content Creation", "Business Communication", "Productivity", "AI Image Generation"
] as const;

/** What to put in each variable. Shared by name so the same input is described the same way everywhere; a test checks every template variable has an entry. */
export const VARIABLE_NOTES: Record<string, string> = {
  feature: "The feature or change to specify, in a sentence or two", users: "Who will use it", constraints: "Deadlines, existing systems, budget or technical limits",
  decision: "The choice you need to make", options: "The options under consideration, one per line", requirements: "What the solution must achieve, such as scale, cost or latency",
  language: "Programming language and version, for example TypeScript 5", test_framework: "Testing library, for example Vitest or pytest", code: "The code, pasted in full",
  goal: "What you want to achieve", changes: "A diff or a plain description of what changed", conventions: "Your team's commit or style conventions, or 'none'",
  focus: "Areas to concentrate on, for example concurrency or error handling", context: "How and where this code or system is used", pr_description: "The pull request's title and description",
  diff: "The diff, pasted in full", standards: "Your team's standards or checklist, or 'none'", error_message: "The exact error text or stack trace", environment: "OS, runtime and library versions",
  tried: "What you have already tried", symptom: "What goes wrong, in observable terms", frequency: "How often it happens and under what conditions", recent_changes: "Anything that changed before it started",
  logs: "Relevant log lines", system: "The system or component that is slow", measurements: "Timings, profiles or metrics you have collected", topic: "The subject, in a phrase or sentence",
  audience: "Who will read or use the result", length: "How long the result should be, such as 'five bullet points' or 'under 200 words'", text: "The text, pasted in full", claim: "The claim to evaluate, quoted or paraphrased",
  sources: "Where the claim comes from and any evidence you already have", paper_notes: "Your notes on the question, method, results and conclusion", word_limit: "Maximum number of words", field: "Academic field",
  draft: "Your draft, pasted in full", course_level: "For example first-year undergraduate or PhD", reviewer_comments: "The reviewer's comments, numbered", manuscript_summary: "A short summary of the manuscript and any changes you made",
  level: "Your current level, for example beginner or intermediate", count: "How many items you want", concept: "The idea you want explained", subject: "The subject you want to study", weeks: "How many weeks you have",
  hours_per_week: "Hours you can study each week", current_level: "What you already know", dataset_description: "What the data is and where it came from", columns: "Column names with types, one per line", dialect: "SQL dialect, for example PostgreSQL",
  schema: "Table definitions or column lists", question: "The question the query should answer", results: "The numbers or output you want interpreted", content_type: "For example blog post, email or report",
  tone: "For example friendly, formal or direct", source: "The original content, pasted in full", target_format: "The format to produce, for example LinkedIn post or newsletter", team_size: "Number of people who will produce the content",
  product: "What you are selling or describing", recipient: "Who you are writing to and their role", ask: "The one thing you need from them", recipient_role: "The person's role and your relationship to them", situation: "What happened, with specifics",
  desired_change: "What you want them to do differently", project: "The project name", status_notes: "Raw notes on progress, blockers and next steps", tasks: "Your tasks, one per line, with any deadlines", hours_per_day: "Focused hours you can work per day",
  notes: "The raw notes, pasted in full", items: "The items to rank, one per line", criteria: "What matters when ranking, for example impact and effort", capacity: "How much can be done, for example 'two people for two weeks'",
  scene_subject: "The main subject, for example 'an old lighthouse keeper'", setting: "Where it takes place", mood: "The feeling the image should give", style: "Visual style, for example 'watercolor' or 'cinematic photograph'", styles_count: "How many different styles to propose",
  background: "The backdrop, for example 'plain white sweep'", lighting: "The lighting, for example 'soft window light'", image_subject: "What the image shows"
};

export const TEMPLATES: Template[] = [
  { id: "sd-spec", category: "Software Development", title: "Feature spec", tags: ["planning", "design"], summary: "A concise technical spec with scope, risks and open questions.",
    description: "Turns a rough feature idea into a short spec you can review with your team. Ambiguities become open questions instead of silent assumptions.",
    examples: ["Spec a CSV export for the reports page", "Plan a notification preferences screen"],
    body: "Write a concise technical spec for {{feature}}.\n\nWho it is for: {{users}}\nConstraints and existing systems: {{constraints}}\n\nInclude: the problem and goals, what is explicitly out of scope, the proposed approach, the main data and API changes, risks, open questions, and a rollout plan. Use short sections and bullet points. If a requirement is ambiguous, list it under open questions instead of guessing." },
  { id: "sd-tradeoff", category: "Software Development", title: "Architecture trade-offs", tags: ["architecture", "decisions"], summary: "Compare options against your requirements and recommend one.",
    description: "Forces a comparison on your actual requirements rather than generic pros and cons, and states what would change the recommendation.",
    examples: ["Postgres vs. DynamoDB for an events table", "Monolith vs. services for a three-person team"],
    body: "Help me decide: {{decision}}.\n\nOptions:\n{{options}}\n\nRequirements:\n{{requirements}}\n\nCompare the options against each requirement in a table, then recommend one. State the assumptions behind the recommendation and what would make you choose differently. Do not invent benchmarks or figures; say when something depends on measurement." },
  { id: "sd-tests", category: "Software Development", title: "Unit tests", tags: ["testing"], summary: "Tests for normal, edge and failure cases.",
    description: "Generates a test suite that covers behavior rather than lines, and flags code that is hard to test.",
    examples: ["Tests for a date-parsing helper", "Tests for a retry wrapper"],
    body: "Write unit tests in {{language}} using {{test_framework}} for this code.\n\nCode:\n{{code}}\n\nCover normal behavior, edge cases and failure cases. Name each test after the behavior it checks. Do not change the code under test; if something is hard to test, say why and suggest a minimal change separately." },
  { id: "sd-refactor", category: "Software Development", title: "Safe refactor plan", tags: ["refactoring"], summary: "Small, reversible steps toward a stated goal.",
    description: "Breaks a refactor into steps that each keep the code working, so it can be reviewed and rolled back one piece at a time.",
    examples: ["Split a 900-line module", "Replace callbacks with async/await"],
    body: "I want to refactor this {{language}} code to {{goal}}.\n\nCode:\n{{code}}\n\nPropose an ordered list of small steps. Each step must keep behavior unchanged and be independently committable. For each, say how I can verify nothing broke. Then show the first step as code." },
  { id: "sd-pr", category: "Software Development", title: "Commit message and PR description", tags: ["git", "documentation"], summary: "Clear history entries from a diff.",
    description: "Writes a commit message and pull request description from the change itself, following your conventions.",
    examples: ["Describe a bug-fix diff", "Summarize a multi-file feature branch"],
    body: "Write a commit message and a pull request description for these changes.\n\nChanges:\n{{changes}}\n\nConventions: {{conventions}}\n\nThe commit subject should be under 72 characters and say what changed and why. The description should cover motivation, what changed, how it was tested (only what the changes show), and anything reviewers should check." },

  { id: "cr-review", category: "Code Review", title: "Code review", tags: ["review", "quality"], summary: "Find bugs and risky patterns, ordered by severity.",
    description: "A general review that explains the cause of each problem and proposes a fix, with the most serious findings first.",
    examples: ["Review a new API handler", "Check a utility function before merging"],
    body: "Review this {{language}} code. Focus on: {{focus}}.\n\nCode:\n{{code}}\n\nIdentify bugs and risky patterns, explain why each happens, and suggest a corrected version. Order findings from most to least severe. Separate real defects from style preferences, and say if you are unsure about something." },
  { id: "cr-security", category: "Code Review", title: "Security review", tags: ["security"], summary: "Look for exploitable weaknesses in context.",
    description: "Reviews code for security problems given how it is used, and distinguishes confirmed issues from things to verify.",
    examples: ["Review a login endpoint", "Check file-upload handling"],
    body: "Do a security review of this {{language}} code.\n\nContext: {{context}}\n\nCode:\n{{code}}\n\nList vulnerabilities such as injection, broken authentication or authorization, unsafe deserialization, secrets in code, and missing input validation. For each: where it is, how it could be exploited, and a fix. Mark each as confirmed from the code or needs verification. Do not report generic issues that this code does not exhibit." },
  { id: "cr-pr", category: "Code Review", title: "Pull request review", tags: ["review", "git"], summary: "Review a diff against the stated intent and your standards.",
    description: "Checks whether a change does what its description claims, then reviews quality and risk.",
    examples: ["Review a teammate's feature PR", "Self-review before requesting review"],
    body: "Review this pull request.\n\nDescription:\n{{pr_description}}\n\nTeam standards: {{standards}}\n\nDiff:\n{{diff}}\n\nFirst say whether the diff does what the description claims. Then list blocking issues, non-blocking suggestions and questions, each tied to the file and line. Note missing tests and any behavior change the description does not mention." },

  { id: "db-error", category: "Debugging", title: "Debug an error", tags: ["errors"], summary: "Diagnose an error message with the likely causes ranked.",
    description: "Gives ranked hypotheses with a quick check for each, rather than a single guess, and avoids repeating what you have already tried.",
    examples: ["A stack trace after upgrading a library", "A build that fails only in CI"],
    body: "Help me debug this error.\n\nError:\n{{error_message}}\n\nRelevant code:\n{{code}}\n\nEnvironment: {{environment}}\nAlready tried: {{tried}}\n\nGive the most likely causes in order, with a quick check that would confirm or rule out each. Then give the fix for the most likely one. Do not suggest what I have already tried." },
  { id: "db-intermittent", category: "Debugging", title: "Intermittent bug investigation", tags: ["investigation"], summary: "A plan to catch a bug that doesn't always happen.",
    description: "For failures you can't reproduce on demand: suggests what to log, what to vary and which patterns to look for.",
    examples: ["A test that fails one run in twenty", "A request that occasionally times out"],
    body: "I have an intermittent bug.\n\nSymptom: {{symptom}}\nFrequency and conditions: {{frequency}}\nRecent changes: {{recent_changes}}\nLogs:\n{{logs}}\n\nList the most plausible causes for something intermittent (such as races, timing, caching, shared state or environment differences). Then propose an investigation plan: what extra logging to add, which variables to isolate, and how to make the failure reproducible." },
  { id: "db-perf", category: "Debugging", title: "Performance bottleneck", tags: ["performance"], summary: "Find where time goes before optimizing.",
    description: "Keeps the focus on measurement first, and ranks candidate fixes by expected payoff and risk.",
    examples: ["A slow dashboard query", "High memory use in a worker"],
    body: "{{system}} is slow or heavy: {{symptom}}.\n\nWhat I have measured:\n{{measurements}}\n\nTell me what the measurements suggest and what is still unknown. List what to measure next. Then list candidate optimizations ranked by likely payoff and risk, and say which ones I should not attempt until I have more data." },

  { id: "r-assistant", category: "Research", title: "Research assistant", tags: ["analysis"], summary: "Separate established facts from open questions.",
    description: "Structures a topic into what is known, what is contested and what would settle it, and flags claims to verify.",
    examples: ["Scope a study on remote work and productivity", "Map what is known about a medical device"],
    body: "Help me structure a study about {{topic}}.\n\nSeparate established facts from hypotheses, list open questions, and suggest the kinds of sources that would verify each claim. Flag anything you are unsure of instead of presenting it as fact, and do not invent citations." },
  { id: "r-summary", category: "Research", title: "Source summary", tags: ["summarizing"], summary: "Summarize a text with its limits made explicit.",
    description: "A summary plus a list of what needs independent checking and what the text leaves out.",
    examples: ["Summarize a long article for a colleague", "Condense a report into five bullets"],
    body: "Summarize the following text for {{audience}} in {{length}}.\n\nText:\n{{text}}\n\nAfter the summary, list claims that need independent verification and anything the text leaves out." },
  { id: "r-claim", category: "Research", title: "Evaluate a claim", tags: ["fact-checking"], summary: "Assess a claim and its evidence without overstating.",
    description: "Weighs how well a claim is supported and says what evidence would be needed, rather than giving a verdict from memory.",
    examples: ["Check a statistic in an article", "Assess a health claim from social media"],
    body: "Evaluate this claim: {{claim}}\n\nWhere it comes from and the evidence I have: {{sources}}\n\nExplain what the claim means precisely, what evidence would support or refute it, and how strong the evidence I gave is. Say what is well established, what is uncertain, and what you cannot assess without checking primary sources. Do not cite specific studies unless you are certain they exist." },

  { id: "ac-abstract", category: "Academic Writing", title: "Abstract", tags: ["writing", "papers"], summary: "A structured abstract from your notes.",
    description: "Drafts an abstract that follows question, method, results, conclusion, staying within your notes and word limit.",
    examples: ["Abstract for a conference submission", "Abstract for a thesis chapter"],
    body: "Write an abstract of at most {{word_limit}} words for a paper in {{field}}.\n\nMy notes:\n{{paper_notes}}\n\nCover the research question, method, main results and conclusion, in that order. Use only what is in my notes; if a result or number is missing, leave a bracketed placeholder instead of inventing one." },
  { id: "ac-argument", category: "Academic Writing", title: "Argument feedback", tags: ["feedback", "essays"], summary: "Feedback on a thesis and its supporting argument.",
    description: "Critiques the reasoning and structure of an essay at the level you specify, without rewriting it for you.",
    examples: ["Feedback on an essay draft", "Stress-test a thesis statement"],
    body: "Give feedback on this draft written at {{course_level}} level.\n\nDraft:\n{{draft}}\n\nIdentify the thesis, then assess whether each paragraph supports it. Point out gaps in reasoning, unsupported claims, and unclear structure. Give three concrete improvements. Do not rewrite the draft; quote short passages when you refer to them." },
  { id: "ac-reviewers", category: "Academic Writing", title: "Response to reviewers", tags: ["peer review"], summary: "A point-by-point reply to reviewer comments.",
    description: "Organizes a rebuttal letter that answers each comment, stays courteous when you disagree, and never claims changes you didn't make.",
    examples: ["Reply to a journal revision request", "Address conference reviews"],
    body: "Draft a point-by-point response to these reviewer comments.\n\nComments:\n{{reviewer_comments}}\n\nWhat I changed and the manuscript context:\n{{manuscript_summary}}\n\nFor each comment: thank the reviewer briefly, state what I did or why I respectfully disagree, and point to where the change is. Only describe changes I listed. Where I have not said what I did, leave a bracketed placeholder." },

  { id: "e-tutor", category: "Learning & Tutoring", title: "Study companion", tags: ["tutoring"], summary: "Step-by-step teaching with check-in questions.",
    description: "Teaches in short steps and checks your understanding before moving on, so you do the thinking.",
    examples: ["Learn recursion as a beginner", "Understand supply and demand"],
    body: "Teach me {{topic}} step by step. I am at a {{level}} level.\n\nAfter each section, ask one quick question to check my understanding and wait for my answer before continuing." },
  { id: "e-quiz", category: "Learning & Tutoring", title: "Quiz generator", tags: ["assessment"], summary: "Practice questions with explanations.",
    description: "Multiple-choice practice with a short explanation for the right answer and why the others are wrong.",
    examples: ["10 questions for an exam on cell biology", "A quick check on SQL joins"],
    body: "Write {{count}} multiple-choice questions about {{topic}} at a {{level}} level.\n\nFor each question give four options, mark the correct one, and explain in one or two sentences why the others are wrong." },
  { id: "l-levels", category: "Learning & Tutoring", title: "Explain at three levels", tags: ["explanation"], summary: "The same idea for a child, a student and an expert.",
    description: "Builds understanding by moving from an everyday analogy to a precise statement, and names common misconceptions.",
    examples: ["Explain compound interest", "Explain how vaccines train the immune system"],
    body: "Explain {{concept}} three times: first so a ten-year-old can follow it, then for a university student new to the subject, then for an expert. Keep each version distinct rather than just longer. End with the most common misconception about it and why it is wrong." },
  { id: "l-plan", category: "Learning & Tutoring", title: "Study plan", tags: ["planning"], summary: "A realistic weekly plan toward a learning goal.",
    description: "Builds a plan from the time you really have, with checkpoints so you can tell whether you are on track.",
    examples: ["Prepare for a certification in 8 weeks", "Learn basic Spanish for a trip"],
    body: "Create a {{weeks}}-week study plan for {{subject}}.\n\nGoal: {{goal}}\nWhat I already know: {{current_level}}\nTime available: {{hours_per_week}} hours per week\n\nFor each week give the topics, specific practice activities, and a checkpoint to test myself. Keep the load realistic for the time I have and say what to cut first if I fall behind." },

  { id: "da-explore", category: "Data Analysis", title: "Explore a dataset", tags: ["exploration"], summary: "A plan for understanding data before modelling it.",
    description: "Proposes checks and questions from the dataset's description, without pretending to have seen the data.",
    examples: ["First look at a customer export", "Plan analysis of survey responses"],
    body: "I have a dataset: {{dataset_description}}\n\nColumns:\n{{columns}}\n\nMy goal: {{goal}}\n\nPropose an exploration plan: data quality checks, summary statistics and plots worth producing, questions the data could answer, and pitfalls such as bias or missing values. You have not seen the data, so do not state any findings; give steps and the code to run them." },
  { id: "da-sql", category: "Data Analysis", title: "Write and explain SQL", tags: ["sql"], summary: "A query for a question, with an explanation.",
    description: "Writes a query against your schema, explains each part, and states the assumptions it made about the data.",
    examples: ["Monthly active users by plan", "Orders with no matching customer"],
    body: "Write a {{dialect}} query that answers: {{question}}\n\nSchema:\n{{schema}}\n\nReturn the query, then explain each clause in plain language. List any assumptions you made about the data, such as duplicates or nulls, and note one way the result could be wrong." },
  { id: "da-findings", category: "Data Analysis", title: "Turn results into findings", tags: ["reporting"], summary: "Interpret numbers for a decision, with caveats.",
    description: "Converts results into plain-language findings tied to a decision, and separates what the numbers show from what they only suggest.",
    examples: ["Explain an A/B test result", "Summarize a quarterly metrics table"],
    body: "Interpret these results for {{audience}}, who need to decide {{decision}}.\n\nResults:\n{{results}}\n\nWrite three to five findings in plain language. For each, say how confident we should be and why. List caveats such as sample size, confounders and what the data cannot tell us. Use only the numbers provided." },

  { id: "cc-outline", category: "Content Creation", title: "Article outline", tags: ["planning"], summary: "A structured outline for a piece aimed at a specific reader.",
    description: "Produces a working title, thesis and sections so the draft has a spine before you write it.",
    examples: ["Outline a post on remote onboarding", "Plan a guide for first-time buyers"],
    body: "Create an outline for an article about {{topic}} for {{audience}}.\n\nInclude a working title, a one-sentence thesis, 4–6 sections with a key point each, and the strongest example or evidence for each section. Suggest what to leave out." },
  { id: "cc-improve", category: "Content Creation", title: "Improve a draft", tags: ["editing"], summary: "Tighten wording without changing the meaning.",
    description: "Edits for clarity and concision while keeping your voice and structure.",
    examples: ["Polish a blog post", "Tighten an announcement"],
    body: "Improve the following {{content_type}}. Keep the original meaning and a natural {{tone}} tone. Remove filler, fix grammar, and keep my structure unless it hurts clarity.\n\nDraft:\n{{draft}}\n\nAfter the edit, list the three most important changes you made." },
  { id: "cc-repurpose", category: "Content Creation", title: "Repurpose content", tags: ["distribution"], summary: "Adapt one piece into another format.",
    description: "Reworks existing content for a new format and audience instead of just shortening it.",
    examples: ["Turn a blog post into a newsletter", "Turn a report into a LinkedIn post"],
    body: "Turn the following content into a {{target_format}} for {{audience}}.\n\nOriginal:\n{{source}}\n\nKeep the key message and any facts exactly as given. Adapt the structure, length and tone to the new format, and do not add claims that are not in the original." },
  { id: "cc-calendar", category: "Content Creation", title: "Content plan", tags: ["planning", "marketing"], summary: "Themes, formats and a realistic cadence.",
    description: "A plan sized to the team that will actually produce it.",
    examples: ["A quarter of posts for a developer tool", "A launch-month plan for a small shop"],
    body: "Create a content plan for {{audience}} about {{subject}}.\n\nInclude 3–4 recurring themes, the best format for each, and a realistic publishing cadence for a team of {{team_size}}. Say what you would drop first if the team is short of time." },
  { id: "cc-landing", category: "Content Creation", title: "Landing page copy", tags: ["copywriting", "marketing"], summary: "Headline, subhead and benefit-led sections.",
    description: "Benefit-led page copy that sticks to what you tell it about the product.",
    examples: ["Copy for a new app's home page", "A product launch page"],
    body: "Write landing page copy for {{product}}, aimed at {{audience}}. Tone: {{tone}}.\n\nProvide three headline options, a subheadline, three benefit sections with proof points, and a closing call to action. Use only facts I have given; mark any proof point that needs real data with [needs data]." },

  { id: "b-email", category: "Business Communication", title: "Professional email", tags: ["email"], summary: "A clear email with one specific ask.",
    description: "Puts the request first and keeps the message short enough to be read.",
    examples: ["Ask a client for a decision", "Request a meeting with a busy executive"],
    body: "Draft an email to {{recipient}} about {{topic}}.\n\nThe single thing I need from them is {{ask}}. Keep it under {{word_limit}} words, state the ask in the first two sentences, and end with a clear next step and date." },
  { id: "b-brief", category: "Business Communication", title: "Decision memo", tags: ["strategy"], summary: "Options, trade-offs and a recommendation.",
    description: "A one-page memo that lets a reader decide quickly and see what would change the answer.",
    examples: ["Recommend a vendor", "Propose a hiring plan"],
    body: "Write a one-page decision memo on {{decision}}.\n\nSet out the context, 2–3 options with costs and risks, a recommendation, and what would change your mind. Audience: {{audience}}. Do not invent figures; use placeholders where numbers are needed." },
  { id: "bc-feedback", category: "Business Communication", title: "Difficult feedback", tags: ["management"], summary: "Specific, respectful feedback about a real situation.",
    description: "Helps phrase feedback around observable behavior and a clear request, and anticipates likely reactions.",
    examples: ["Feedback on missed deadlines", "Address unclear ownership with a peer"],
    body: "Help me give feedback to {{recipient_role}}.\n\nWhat happened: {{situation}}\nWhat I want to change: {{desired_change}}\n\nWrite what I could say, focused on observable behavior and its impact rather than character. Include a clear request, an invitation for their view, and two likely reactions with how to respond to each." },
  { id: "bc-update", category: "Business Communication", title: "Stakeholder update", tags: ["reporting"], summary: "A status update that leads with what matters.",
    description: "Turns raw progress notes into a short update with status, risks and the decisions needed from the reader.",
    examples: ["Weekly project update to leadership", "Status note to a client"],
    body: "Write a status update on {{project}} for {{audience}}.\n\nMy notes:\n{{status_notes}}\n\nStart with an overall status (on track, at risk or blocked) and one sentence of why. Then give progress, risks with owners, and any decision or help needed from the reader. Keep it under 200 words and use only what is in my notes." },

  { id: "pr-plan", category: "Productivity", title: "Weekly planner", tags: ["planning"], summary: "Turn a task list into a realistic week.",
    description: "Schedules by real capacity and leaves buffer for the unexpected.",
    examples: ["Plan a week with three deadlines", "Fit study around a job"],
    body: "Here are my tasks and constraints for the week:\n{{tasks}}\n\nBuild a realistic plan with no more than {{hours_per_day}} focused hours per day. Put the hardest work first, leave buffer time, and tell me what to defer if it does not fit." },
  { id: "pr-meeting", category: "Productivity", title: "Meeting notes to actions", tags: ["meetings"], summary: "Decisions, owners and deadlines from raw notes.",
    description: "Extracts commitments and flags missing owners or dates instead of inventing them.",
    examples: ["Clean up notes from a planning meeting", "Turn a call transcript into follow-ups"],
    body: "Turn these meeting notes into a summary.\n\nNotes:\n{{notes}}\n\nList decisions made, action items with an owner and deadline (write \"unassigned\" if missing), and open questions." },
  { id: "pr-prioritize", category: "Productivity", title: "Prioritize a backlog", tags: ["prioritization"], summary: "Rank items against criteria and capacity.",
    description: "Ranks by your criteria, shows its reasoning, and draws a line at what fits in your capacity.",
    examples: ["Rank a product backlog", "Choose this month's projects"],
    body: "Prioritize these items:\n{{items}}\n\nCriteria: {{criteria}}\nCapacity: {{capacity}}\n\nRank them and give a one-line reason for each. Draw a line where capacity runs out, name the one item you would cut first, and point out any item whose ranking depends on information I have not given." },

  { id: "im-scene", category: "AI Image Generation", title: "Detailed scene prompt", tags: ["image prompt"], summary: "A rich, specific prompt for an image model.",
    description: "Writes a text prompt to paste into an image generator. PromptPilot itself generates text only, so this produces the prompt, not the image.",
    examples: ["A moody illustration for an article header", "A concept image for a game setting"],
    body: "Write a detailed prompt for an AI image generator.\n\nSubject: {{scene_subject}}\nSetting: {{setting}}\nMood: {{mood}}\nStyle: {{style}}\n\nDescribe the composition, camera angle or framing, lighting, color palette and notable details in one flowing paragraph of concrete visual language. Avoid vague words like \"beautiful\". Then give three short variations that each change one element." },
  { id: "im-styles", category: "AI Image Generation", title: "Style exploration", tags: ["image prompt"], summary: "The same subject in several distinct styles.",
    description: "Helps you find a direction by giving each style its own prompt, so results are easy to compare.",
    examples: ["Explore looks for a brand mascot", "Try styles for a book cover"],
    body: "For the subject \"{{image_subject}}\", propose {{styles_count}} clearly different visual styles for an AI image generator. For each, give the style name and a ready-to-use prompt that keeps the subject the same but changes medium, palette, lighting and composition. Note what each style would suit, such as editorial, social media or print." },
  { id: "im-product", category: "AI Image Generation", title: "Product photo prompt", tags: ["image prompt", "marketing"], summary: "A studio-style product shot description.",
    description: "A prompt for a clean product image. Real products are rarely reproduced exactly by image models, so check the result against the real item before using it commercially.",
    examples: ["A hero image for an online shop", "A mock-up for a pitch deck"],
    body: "Write a prompt for an AI image generator that creates a product photograph of {{product}}.\n\nBackground: {{background}}\nLighting: {{lighting}}\n\nSpecify the camera angle, lens feel, surface and reflections, and depth of field. Keep the product the clear focus and avoid readable text or logos in the image. Give one alternative with a lifestyle setting." }
];

export const templateVariables = (t: Template) => extractVariables(t.body);
/** Notes for the variables in a piece of text (a template body, or a customized copy of one). Variables without a known note are left out. */
export const notesForBody = (body: string): Record<string, string> => Object.fromEntries(extractVariables(body).filter(v => VARIABLE_NOTES[v]).map(v => [v, VARIABLE_NOTES[v]]));
/** Notes for a template's variables. Every variable has one (enforced by tests). */
export const templateNotes = (t: Template): Record<string, string> => notesForBody(t.body);
/** What a prompt created from this template starts with. `body` lets a customized text replace the original. */
export const seedFromTemplate = (t: Template, body = t.body) => ({ title: t.title, body, category: t.category, tags: [...t.tags], description: t.summary, variableNotes: notesForBody(body) });
