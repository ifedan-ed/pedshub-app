// What each figure on Home's "Your progress" means, as its ⓘ says it
// (components/StatInfo). Each line is the server's arithmetic in plain words,
// written against the code that counts it (pedshub-go
// internal/insights/history.go Dashboard, GET /attempts/stats/dashboard);
// when that code changes what it counts, the line changes with it. The
// website says the same things beside its own figures
// (frontend/src/utils/statInfo.js).
export const STAT_INFO = {
  // questions_seen ÷ bank_total. questions_seen is InsightQuestionsSeenAndRight
  // (db/queries/insights.sql): every distinct question of that same bank (live,
  // not hidden, in the study objective) in the learner's sittings, answered or
  // not, finished or not; repetitions and expired sittings left out.
  bankSeen:
    "Different questions from this study objective’s bank in your sessions, answered or left blank, out of all the questions in that bank. Repeat sessions are left out.",
  // questions_correct ÷ questions_seen: right at least once, of those met
  // (the same questions, the same sittings).
  answeredCorrectly:
    "Of those questions, how many you’ve got right at least once, repeat sessions left out. Questions you left blank count as not right.",
  // average_score: the mean of study.ScorePercent (score ÷ answered) over
  // finished sittings that are not repetitions and have at least one answer;
  // each sitting weighs the same.
  averageSession:
    "Your finished sessions’ scores averaged, each session counting the same, out of the questions you answered in it. Sessions with nothing answered and repeat sessions are left out.",
} as const;
