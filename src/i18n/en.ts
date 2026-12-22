import type { BankId, EntryStatus, SessionMode } from '../types';

export type Language = 'en' | 'zh';

export type ValidationMessageKey =
  | 'identifierRequired'
  | 'loginPasswordRequired'
  | 'usernameRequired'
  | 'usernamePattern'
  | 'emailRequired'
  | 'emailInvalid'
  | 'registerPasswordRequired'
  | 'passwordLength'
  | 'passwordWhitespace'
  | 'passwordBytes'
  | 'usernameTaken'
  | 'emailTaken';

/**
 * Every user-facing system string in the app. English is the source of truth
 * for the shape; `zh.ts` is typed against `Messages` so a missing or
 * mismatched Chinese message fails the typecheck.
 */
export const en = {
  common: {
    brandHome: 'KET Words home',
    skipToContent: 'Skip to content',
    appPill: 'A2 Key vocabulary',
    language: 'Language',
    listen: 'Listen',
    listenTo: (text: string) => `Listen to ${text}`,
    pronunciationUnavailable: 'Pronunciation is not available in this browser',
    switchToDark: 'Switch to dark mode',
    switchToLight: 'Switch to light mode',
    tryAgain: 'Try again',
    fallbackError: 'Something went wrong. Please try again.',
    entriesLabel: 'entries',
    learnedLabel: 'learned',
    accuracyLabel: 'accuracy',
    entriesCount: (count: string) => `${count} entries`,
    entryCount: (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`,
    clearSearch: 'Clear search',
    backToHome: 'Home',
  },
  nav: {
    home: 'Home',
    units: 'Units',
    topics: 'Topics',
    roots: 'Roots',
    mistakes: 'Mistakes',
    progress: 'Progress',
    startTest: 'Start test',
    primary: 'Primary navigation',
    primaryMobile: 'Primary mobile navigation',
  },
  app: {
    description:
      'Practise A2 Key (KET) vocabulary with quick meaning, recall and spelling tests, and see what you have learned.',
    loadingTitle: 'Loading your word bank…',
    loadingMessage: 'Fetching the libraries and your progress.',
    loadErrorTitle: "We couldn't load your word bank.",
    checkingSessionTitle: 'Checking your session…',
    checkingSessionMessage: 'One moment while we restore your account.',
    bootErrorTitle: "We couldn't reach KET Words.",
    bootErrorFallback: 'Please try again in a moment.',
  },
  home: {
    heroPill: 'A2 Key vocabulary',
    heroTitle: 'Test your KET words.',
    heroLead: 'Pick a library, sit a short test, and see what sticks.',
    wordOfDay: 'Word of the day',
    wordOfDayAria: (term: string) => `Word of the day: ${term}`,
    librariesAria: 'Libraries',
    emptyLibraries: 'No libraries are available yet. Please try again in a moment.',
    openLibraryAria: (title: string, entries: string, learned: string) =>
      `Open ${title}: ${entries} entries, ${learned} learned`,
    libraryFooter: (entries: string, learned: string) =>
      `${entries} entries · ${learned} learned`,
    open: 'Open',
    metricsAria: 'Progress at a glance',
    explored: 'Explored',
    learned: 'Learned',
    accuracy: 'Accuracy',
  },
  bankPage: {
    unavailable: "This library isn't available right now. Please try again later.",
    factsAria: 'Library facts',
    quickTest: 'Quick test',
    browseEyebrow: 'Browse the library',
    groupProgressAria: (title: string, learned: number, total: number) =>
      `${title}: ${learned} of ${total} learned`,
    groupGarlandAria: (title: string, explored: string, total: string) =>
      `${title}: ${explored} of ${total} entries explored`,
    groupLearned: (learned: string) => `${learned} learned`,
    groupExplored: (practised: string, total: string) => `${practised} of ${total} explored`,
    groupFullBloom: 'Full bloom: every entry learned',
    groupSprouting: 'Sprouting: every entry explored, not all learned yet',
  },
  groupPage: {
    testTitle: (title: string) => `Test ${title}`,
    fullList: 'Full list',
    filterAria: 'Filter by progress',
    visibilityAria: 'Show or hide English and Chinese, including the word type',
    hideEnglish: 'Hide English',
    showEnglish: 'Show English',
    hideChinese: 'Hide Chinese and word type',
    showChinese: 'Show Chinese and word type',
    revealEnglish: 'Reveal English',
    revealChinese: 'Reveal Chinese and word type',
    entriesShown: (shown: number, total: number) => `${shown} of ${total} entries shown`,
    entriesTotal: (total: number) => `${total} entries`,
    empty: 'No entries match your current search and filter.',
    clearFilters: 'Clear filters',
  },
  quickTest: {
    heading: (library: string) => `Quick test · ${library}`,
    back: (library: string) => `Back to ${library}`,
    lead: 'Choose a question style, how many questions and the word order, then start the whole-library test.',
  },
  banks: {
    units: {
      title: 'Unit Words',
      description: 'The core KET word list, organised into 30 study units.',
      navLabel: 'Units',
      kicker: 'Library 01',
      groupNounSingular: 'unit',
      groupNounPlural: 'units',
      scopeNoun: 'unit',
      countGroups: (count: number) => `${count} units`,
      groupFact: 'units',
      allScopeTitle: 'All units',
      backToAll: 'All units',
      browseLabel: 'Browse units',
      entriesHeading: 'Words in this unit',
      searchPlaceholder: 'Search this unit...',
      searchGroupsLabel: 'Search units or entries',
      searchGroupsPlaceholder: 'Search units or entries...',
      filteredGroups: (shown: number, total: number) => `${shown} of ${total} units shown`,
      groupsTotal: (total: number) => `${total} units`,
      emptyGroups: (query: string) =>
        `No units match “${query}”. Try an English word, a morpheme, or a Chinese meaning.`,
      testAllTitle: 'Test all units',
      testAllIntro: (entries: string) =>
        `A quick mix drawn from all ${entries} entries in this library.`,
      groupIntroSmall: (count: number) =>
        `This unit has ${count} entries, so a test uses all of them.`,
      groupIntroDefault: (count: number) =>
        `A quick mix drawn from the ${count} entries in this unit.`,
      groupHeaderDesc: (entries: string) =>
        `${entries} entries in this unit. Test it on its own, or browse the full list below.`,
      chooseAnother: 'Choose another unit',
    },
    topics: {
      title: 'Topic Words',
      description: 'Everyday vocabulary grouped into 43 useful topics, from food to travel.',
      navLabel: 'Topics',
      kicker: 'Library 02',
      groupNounSingular: 'topic',
      groupNounPlural: 'topics',
      scopeNoun: 'topic',
      countGroups: (count: number) => `${count} topics`,
      groupFact: 'topics',
      allScopeTitle: 'All topics',
      backToAll: 'All topics',
      browseLabel: 'Browse topics',
      entriesHeading: 'Words in this topic',
      searchPlaceholder: 'Search this topic...',
      searchGroupsLabel: 'Search topics or entries',
      searchGroupsPlaceholder: 'Search topics or entries...',
      filteredGroups: (shown: number, total: number) => `${shown} of ${total} topics shown`,
      groupsTotal: (total: number) => `${total} topics`,
      emptyGroups: (query: string) =>
        `No topics match “${query}”. Try an English word, a morpheme, or a Chinese meaning.`,
      testAllTitle: 'Test all topics',
      testAllIntro: (entries: string) =>
        `A quick mix drawn from all ${entries} entries in this library.`,
      groupIntroSmall: (count: number) =>
        `This topic has ${count} entries, so a test uses all of them.`,
      groupIntroDefault: (count: number) =>
        `A quick mix drawn from the ${count} entries in this topic.`,
      groupHeaderDesc: (entries: string) =>
        `${entries} entries in this topic. Test it on its own, or browse the full list below.`,
      chooseAnother: 'Choose another topic',
    },
    roots: {
      title: 'Roots & Affixes',
      description: 'Prefixes, roots, and suffixes that help you unlock unfamiliar words.',
      navLabel: 'Roots',
      kicker: 'Library 03',
      groupNounSingular: 'morpheme group',
      groupNounPlural: 'morpheme groups',
      scopeNoun: 'group',
      countGroups: (count: number) => `${count} groups`,
      groupFact: 'morpheme groups',
      allScopeTitle: 'All roots & affixes',
      backToAll: 'All morpheme groups',
      browseLabel: 'Choose a morpheme group',
      entriesHeading: 'Morphemes in this group',
      searchPlaceholder: 'Search morphemes or meanings...',
      searchGroupsLabel: 'Search morpheme groups or entries',
      searchGroupsPlaceholder: 'Search morpheme groups or entries...',
      filteredGroups: (shown: number, total: number) =>
        `${shown} of ${total} morpheme groups shown`,
      groupsTotal: (total: number) => `${total} morpheme groups`,
      emptyGroups: (query: string) =>
        `No morpheme groups match “${query}”. Try an English word, a morpheme, or a Chinese meaning.`,
      testAllTitle: 'Test all morpheme groups',
      testAllIntro: (entries: string) =>
        `A quick mix drawn from all ${entries} entries in this library.`,
      groupIntroSmall: (count: number) =>
        `This morpheme group has ${count} entries, so a test uses all of them.`,
      groupIntroDefault: (count: number) =>
        `A quick mix drawn from the ${count} entries in this morpheme group.`,
      groupHeaderDesc: (entries: string) =>
        `${entries} entries in this morpheme group. Test it on its own, or browse the full list below.`,
      chooseAnother: 'Choose another morpheme group',
    },
  } satisfies Record<BankId, Record<string, unknown>>,
  modes: {
    'en-zh': {
      name: 'Meaning match',
      shortName: 'Meaning',
      description: 'See an English word or morpheme and choose its Chinese meaning.',
    },
    'zh-en': {
      name: 'Word recall',
      shortName: 'Recall',
      description: 'Read a Chinese meaning and find the English word or morpheme.',
    },
    spelling: {
      name: 'Spelling',
      shortName: 'Spelling',
      description: 'Use the Chinese clue to type the English word or morpheme.',
    },
    mixed: {
      name: 'Mixed challenge',
      shortName: 'Mixed',
      description: 'A balanced mix of meaning, recall, and spelling questions.',
    },
  } satisfies Record<SessionMode, { name: string; shortName: string; description: string }>,
  modeCopy: {
    noun: (bank: BankId): string => (bank === 'roots' ? 'morpheme' : 'word'),
    description: {
      'en-zh': (noun: string) => `See an English ${noun} and choose its Chinese meaning.`,
      'zh-en': (noun: string) => `Read a Chinese meaning and find the English ${noun}.`,
      spelling: (noun: string) => `Use the Chinese clue to type the English ${noun}.`,
      mixed: (_noun: string) => 'A balanced mix of meaning, recall, and spelling questions.',
    } satisfies Record<SessionMode, (noun: string) => string>,
  },
  learn: {
    all: 'All',
    status: {
      new: 'New',
      learning: 'Learning',
      learned: 'Learned',
    } satisfies Record<EntryStatus, string>,
    learnedCaption: 'learned',
    notStarted: 'Not started',
    learnedBadge: 'LEARNED',
    learnedBadgeTitle: 'Two correct answers in a row — marked as learned',
    streakAria: (filled: number) => `Correct answers in a row: ${filled} of 2`,
    streakEntryAria: (term: string, filled: number) =>
      `${term}: ${filled} correct in a row; 2 marks it learned`,
    segmentAria: (learned: number, learning: number, newCount: number) =>
      `${learned} learned, ${learning} learning, ${newCount} not started`,
    note: {
      before: 'An entry is marked ',
      strong: 'learned',
      after: ' once you answer it correctly twice in a row. A wrong answer resets that run and brings it back for another round.',
    },
  },
  launcher: {
    eyebrow: 'Quick test',
    defaultIntro: 'Smart selection gives extra attention to entries you have not learned yet.',
    estimateAria: (minutes: number) => `About ${minutes} minutes`,
    estimate: (minutes: number) => `About ${minutes} min`,
    questionStyleAria: 'Question style',
    questionStyleLabel: 'Question style',
    questionsAria: 'Number of questions',
    questionsLabel: 'Questions',
    all: 'All',
    allScopeTitle: (count: number, scopeNoun: string) =>
      `All ${count} entries in this ${scopeNoun}`,
    questionCount: (count: number) => `${count} ${count === 1 ? 'question' : 'questions'}`,
    allHint: (count: number) => `Every entry in this group: ${count} questions in total.`,
    libraryOnlyHint: 'Whole-library tests use 10, 20, 30 or 50 questions.',
    wordOrderAria: 'Word order',
    wordOrderLabel: 'Word order',
    shuffleLabel: 'Shuffle words',
    shuffleHint: 'Randomise the order of questions in this test',
    footerMode: (modeName: string, available: number) =>
      ` · ${modeName} · ${available} available`,
    startTest: 'Start test',
  },
  quiz: {
    controlsAria: 'Test controls',
    playPronunciation: 'Play pronunciation',
    autoPlayTitle: 'Speak each English word automatically in meaning-match questions',
    autoPlayLabel: 'Auto-play',
    autoPlayAria: 'Auto-play word audio',
    soundEffectsTitle: 'Mute feedback and game sounds; word audio still plays',
    soundEffectsLabel: 'Sound effects',
    soundEffectsAria: 'Sound effects',
    settings: 'Settings',
    settingsTitle: 'Show or hide test settings',
    exit: 'Exit',
    exitAria: (exitLabel: string) => `Exit test and return to ${exitLabel}`,
    loadingTitle: 'Building your round…',
    loadingMessage: (scopeLabel: string) =>
      `Choosing questions from ${scopeLabel} and syncing your progress.`,
    startErrorTitle: "We couldn't start this test.",
    backTo: (exitLabel: string) => `Back to ${exitLabel}`,
    noQuestions: 'There are no questions for this round yet. Please try again.',
    libraryFallback: 'Library',
    resultsToolbar: 'Results',
    resultsTitle: 'Test results',
    questionCounter: (index: number, total: number) => `Question ${index} of ${total}`,
    correct: 'Correct!',
    incorrect: 'Not quite.',
    correctMeaning: 'Correct meaning: ',
    correctAnswer: 'Correct answer: ',
    youWrote: 'You wrote: ',
    ok: 'OK',
    letterHint: 'Letter hint',
    letterCountSr: (count: number) => `The answer has ${count} letters.`,
    spellingLabel: 'Your spelling answer',
    spellingPlaceholder: 'Type the English word or morpheme...',
    checkAnswer: 'Check answer',
    checking: 'Checking…',
    checked: 'Checked',
    answerChoicesAria: 'Answer choices',
    roundProgress: 'Round progress',
    questionNavAria: 'Question navigation',
    previous: 'Previous',
    next: 'Next',
    previousTitle: 'Previous question',
    nextTitle: (isLast: boolean): string =>
      isLast ? 'Finish and see results' : 'Next question',
    finishing: 'Finishing…',
    roundStatsAria: 'Round statistics',
    metricCorrect: 'Correct',
    metricAccuracy: 'Accuracy',
    metricCombo: 'Combo',
    metricLearned: 'Learned',
    comboCelebrationTitle: (count: number) => `${count} in a row!`,
    comboCelebrationBody: (count: number) =>
      `${count} correct answers in a row. Keep blooming!`,
    comboCelebrationAria: (count: number) =>
      `Combo milestone: ${count} correct answers in a row`,
    scoreRingAria: (accuracy: number) => `Score: ${accuracy} percent`,
    resultsCompleteEyebrow: (scopeLabel: string) => `Test complete · ${scopeLabel}`,
    resultsAnswered: {
      before: (_modeName: string) => 'You answered ',
      strong: (correct: number, total: number) => `${correct} of ${total}`,
      after: (modeName: string) => ` correctly in ${modeName}.`,
    },
    tryAgain: 'Try again',
    worthAnotherLook: 'Worth another look',
    reviewMistakes: 'Review mistakes',
    cleanSweepTitle: 'Clean sweep',
    cleanSweepBody:
      'Every entry in this round was answered correctly. Come back later to keep them fresh.',
    srTestHeading: (scopeTitle: string, modeName: string) => `${scopeTitle} · ${modeName} test`,
  },
  score: {
    perfect: { title: 'Perfect round!', body: 'Every single answer was spot on.' },
    great: { title: 'Outstanding work!', body: 'Your word bank is looking stronger.' },
    good: { title: 'Nice progress!', body: 'A little review will lock those entries in.' },
    fair: { title: 'Good effort!', body: 'Mistakes are where the learning happens.' },
    keepGoing: { title: 'Keep going!', body: 'Try the round again and watch them stick.' },
  },
  mistakes: {
    heading: 'Mistakes',
    lead: 'Wrong answers stay here until you answer them correctly twice in a row.',
    activeCount: (count: number): string =>
      count === 1 ? 'active mistake' : 'active mistakes',
    retestLabel: 'Mistakes re-test',
    retestHeading: 'Re-test all mistakes',
    toReview: (count: number) => `${count} to review`,
    allClear: 'All clear',
    retestLead:
      'A re-test runs every active mistake once. Answer an entry correctly twice in a row to mark it LEARNED and clear it from this list.',
    retestFooterMode: (modeName: string) => ` · ${modeName} · re-tests all active mistakes`,
    retestEmpty:
      'No active mistakes right now. Wrong answers stay here until you answer them correctly twice in a row.',
    listHeading: 'Active mistakes',
    listEntries: (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`,
    nothingToReview: 'Nothing to review',
    emptyList:
      "No active mistakes. Wrong answers will appear here until you've answered them correctly twice in a row.",
    missedOnce: 'Missed once',
    missedTimes: (count: number) => `Missed ${count} times`,
    openGroup: 'Open group',
    shuffleHint: 'Randomise the order of questions in this re-test',
  },
  progress: {
    heading: 'Progress',
    lead: 'Every answer is saved to your account.',
    libraryFilterAria: 'Library filter',
    allLibraries: 'All libraries',
    metricsAria: 'Progress at a glance',
    explored: 'Explored',
    accuracy: 'Accuracy',
    learned: 'Learned',
    tests: 'Tests',
    dailyHeading: 'Daily progress',
    dailyMeta: 'Last 30 days · all libraries',
    learningProgressHeading: 'Learning progress',
    entriesMeta: (count: string) => `${count} entries`,
    accuracyByModeHeading: 'Accuracy by mode',
    answersMeta: (count: string) => `${count} answers`,
    modeAccuracyAria: (
      mode: string,
      accuracy: number,
      correct: string,
      total: string,
    ) =>
      `${mode}: ${accuracy}% accuracy, ${correct} correct out of ${total} ${
        total === '1' ? 'answer' : 'answers'
      }`,
    modeNotPractisedAria: (mode: string) => `${mode}: not practised yet`,
    worthAnotherLook: 'Worth another look',
    toRevisit: (count: number) => `${count} to revisit`,
    allClear: 'All clear',
    reviewAria: (term: string, gloss: string, group: string) =>
      `Review ${term}: ${gloss} in ${group}`,
    emptyFirstTest: 'Your review list will appear after your first test.',
    emptyNoMistakes:
      'No active mistakes right now. Wrong answers stay here until you answer them correctly twice in a row.',
    reviewAllMistakes: 'Review all mistakes',
    recentTests: 'Recent tests',
    totalTests: (count: string) => `${count} total`,
    noTests: 'No tests yet',
    emptyTests: 'Completed tests will show up here, including score, mode, and scope.',
  },
  chart: {
    answered: 'Answered',
    correct: 'Correct',
    totalAnswers: (answered: string, days: number) =>
      `${answered} ${answered === '1' ? 'answer' : 'answers'} in ${days} days`,
    ariaLabel: (days: number, answered: string, correct: string) =>
      `Daily progress for the last ${days} days: ${answered} ${
        answered === '1' ? 'answer' : 'answers'
      }, ${correct} correct.`,
    pointTitle: (date: string, answered: string, correct: string) =>
      `${date}: ${answered} ${answered === '1' ? 'answer' : 'answers'}, ${correct} correct`,
    empty: (days: number) =>
      `No answers in the last ${days} days yet. Finish a test to start your curve.`,
    caption: (days: number) => `Daily activity for the last ${days} days`,
    date: 'Date',
    answeredColumn: 'Answered',
    correctColumn: 'Correct',
  },
  sessions: {
    scoreAria: (correct: number, total: number, accuracy: number) =>
      `${correct} out of ${total}, ${accuracy}%`,
  },
  dates: {
    today: 'Today',
    yesterday: 'Yesterday',
    recently: 'Recently',
  },
  auth: {
    signInTitle: 'Sign in',
    signInHeading: 'Welcome back.',
    signInLead:
      'Sign in to keep your learned words, mistakes, and audio settings with your account.',
    newHere: 'New to KET Words?',
    createAccountLink: 'Create an account',
    createTitle: 'Create account',
    createHeading: 'Create your account.',
    createLead:
      'Save your learned words, mistakes, and audio settings, and pick up where you left off.',
    haveAccount: 'Already have an account?',
    signInLink: 'Sign in',
    identifierLabel: 'Username or email',
    identifierPlaceholder: 'username or you@example.com',
    loginPasswordLabel: 'Password',
    loginPasswordPlaceholder: 'Your password',
    usernameLabel: 'Username',
    usernamePlaceholder: '3–32 letters, numbers, . _ - (no spaces)',
    emailLabel: 'Email',
    emailPlaceholder: 'you@example.com',
    registerPasswordLabel: 'Password',
    registerPasswordPlaceholder: '8–72 characters',
    signInButton: 'Sign in',
    signingIn: 'Signing in…',
    guestEntry: 'GUEST ENTRY',
    guestEntryBusy: 'Entering guest…',
    guestEntryHint: 'Signs in to the shared guest account; guest progress is shared.',
    createAccountButton: 'Create account',
    creatingAccount: 'Creating account…',
    invalidCredentials: 'Incorrect username/email or password. Please try again.',
    validation: {
      identifierRequired: 'Enter your username or email.',
      loginPasswordRequired: 'Enter your password.',
      usernameRequired: 'Choose a username.',
      usernamePattern:
        'Use 3–32 characters: start with a letter, digit, or underscore, then letters, digits, "_", ".", or "-" (no spaces).',
      emailRequired: 'Enter your email address.',
      emailInvalid: 'Enter a valid email address.',
      registerPasswordRequired: 'Choose a password.',
      passwordLength: 'Use a password of 8–72 characters.',
      passwordWhitespace: 'Password must not be only whitespace.',
      passwordBytes: 'Password must be at most 72 bytes long.',
      usernameTaken: 'That username is already taken.',
      emailTaken: 'That email is already registered.',
      serverMessage: (_field: string, message: string) => message,
    },
  },
  account: {
    menuAria: (username: string) => `Account menu: ${username}`,
    defaultModeLabel: 'Default test mode',
    defaultModeHint:
      'Preselected in test launchers; you can still change the mode for each test.',
    autoPlayLabel: 'Auto-play audio',
    autoPlayHint: 'Speak English words in meaning-match tests',
    effectsHeading: 'Effects',
    effectsHint:
      'One rich effects profile is always on. Sound effects covers feedback and game sounds only. Word pronunciation and Auto-play audio are separate.',
    soundEffectsLabel: 'Sound effects',
    soundEffectsHint: 'Feedback and game sounds; word audio is unaffected',
    ambientSoundLabel: 'Ambient sound',
    ambientSoundHint: 'Optional soft wind and birdsong; fades out when the tab is hidden',
    hapticsLabel: 'Haptics',
    hapticsHint: 'Short vibration feedback where this device supports it',
    hapticsUnsupportedHint: 'This device does not support vibration',
    signingOut: 'Signing out…',
    signOut: 'Sign out',
  },
  errors: {
    fallback: 'Something went wrong. Please try again.',
    httpStatus: (status: number) => `Request failed (${status}).`,
    validation: 'Please check the highlighted fields and try again.',
    byCode: {
      NETWORK_ERROR: 'Could not reach the server. Check your connection and try again.',
      VALIDATION_ERROR: 'Please check the highlighted fields and try again.',
      INVALID_JSON: 'The request could not be read. Please try again.',
      INVALID_REQUEST: 'The request was not valid. Please try again.',
      UNAUTHENTICATED: 'Your session has expired. Please sign in again.',
      INVALID_CREDENTIALS: 'Incorrect username/email or password. Please try again.',
      USERNAME_TAKEN: 'That username is already taken.',
      EMAIL_TAKEN: 'That email is already registered.',
      NOT_FOUND: 'The requested item could not be found.',
      LIBRARY_NOT_FOUND: 'That library could not be found.',
      GROUP_NOT_FOUND: 'That group could not be found.',
      ENTRY_NOT_FOUND: 'That entry could not be found.',
      SESSION_NOT_FOUND: 'This test could not be found. Start a new test to keep practising.',
      ENTRY_NOT_IN_SESSION: 'That entry is not part of this test.',
      ALREADY_ANSWERED: 'This question has already been answered.',
      SESSION_NOT_ACTIVE: 'This test has already ended. Start a new test to keep practising.',
      NO_MISTAKES: 'There are no active mistakes to review.',
      EMPTY_SCOPE: 'There are no entries in this selection yet.',
      INVALID_CURRENT_PASSWORD: 'Your current password is incorrect.',
      PAYLOAD_TOO_LARGE: 'That request was too large. Please try again.',
      UNSUPPORTED_MEDIA_TYPE: 'The request format is not supported.',
      INTERNAL_ERROR: 'The server ran into a problem. Please try again.',
      DATABASE_UNAVAILABLE: 'Database unavailable.',
      FRONTEND_NOT_BUILT: 'The app is not built yet. Please try again later.',
    } as Record<string, string>,
  },
};

export type Messages = typeof en;
