/**
 * Fuzzy matching of a term against a text, in which characters of the term have
 * to appear in the text in the same order, but not necessarily next to each
 * other (e.g. "sf" matches "San Francisco"). Matches are scored, so that they
 * can be ranked, and the positions of the matching characters are found, so
 * that they can be highlighted.
 *
 * This is the algorithm of fzy (https://github.com/jhawthorn/fzy, MIT license):
 * each matching character gets a bonus depending on what precedes it (e.g. the
 * start of a word), consecutive matching characters get a bonus, and characters
 * skipped get a small penalty. Of all the ways the term matches the text, the
 * one with the best score is found with dynamic programming, in `O(n*m)` time
 * and space, where `n` and `m` are the lengths of the term and the text.
 */

const {max} = Math

const SCORE_GAP_LEADING = -0.005
const SCORE_GAP_TRAILING = -0.005
const SCORE_GAP_INNER = -0.01
const SCORE_MATCH_CONSECUTIVE = 1.0
const SCORE_MATCH_SLASH = 0.9
const SCORE_MATCH_WORD = 0.8
const SCORE_MATCH_CAPITAL = 0.7
const SCORE_MATCH_DOT = 0.6

/** The score of a text equal to the term, which is better than any other. */
export const SCORE_MAX = Number.MAX_VALUE
/** The score of a text too long to be scored, which is worse than any other. */
export const SCORE_MIN = -Number.MAX_VALUE

/** Texts longer than this aren't scored, as that takes `O(n*m)` space. */
const MAX_LENGTH = 1024

export type FuzzyMatch = {
  score: number
  /** The positions of the characters of the text matching the term. */
  positions: number[]
}

/**
 * A fuzzy matching problem, where `n` and `m` are the lengths of the term and
 * the text (in characters, whatever these are), `matches(i, j)` tells whether
 * the `i`-th character of the term matches the `j`-th character of the text,
 * and `bonus(j)` is the bonus of the `j`-th character of the text if it matches.
 */
export type FuzzyProblem = {
  n: number
  m: number
  matches: (i: number, j: number) => boolean
  bonus: (j: number) => number
}

function is_lower(char: string): boolean {
  return char != char.toUpperCase()
}

function is_upper(char: string): boolean {
  return char != char.toLowerCase()
}

/**
 * The bonus of a character of a text matching a character of a term, given the
 * character preceding it (`null` at the start of the text).
 */
export function bonus_of(prev: string | null, char: string): number {
  if (prev == null || prev == "/") {
    return SCORE_MATCH_SLASH
  } else if (prev == ".") {
    return SCORE_MATCH_DOT
  } else if (/^[\s\p{P}]/u.test(prev)) {
    return SCORE_MATCH_WORD
  } else if (is_lower(prev) && is_upper(char)) {
    return SCORE_MATCH_CAPITAL
  } else {
    return 0
  }
}

/**
 * The positions of the first characters of the text matching the term, without
 * scoring, or `null` if the term doesn't match.
 */
function first_positions({n, m, matches}: FuzzyProblem): number[] | null {
  const positions: number[] = []
  for (let i = 0, j = 0; i < n; i++, j++) {
    while (j < m && !matches(i, j)) {
      j++
    }
    if (j == m) {
      return null
    }
    positions.push(j)
  }
  return positions
}

/**
 * Finds the best match of the term in the text, or `null` if the term doesn't
 * match. With `positions=false`, only the score is computed.
 */
export function fuzzy_match(problem: FuzzyProblem, positions: boolean = true): FuzzyMatch | null {
  const {n, m, matches, bonus} = problem

  const first = first_positions(problem)
  if (first == null) {
    return null
  } else if (n == 0) {
    return {score: 0, positions: []}
  } else if (n == m) {
    // Every character matches, so the text equals the term.
    return {score: SCORE_MAX, positions: first}
  } else if (m > MAX_LENGTH) {
    return {score: SCORE_MIN, positions: first}
  }

  // `D[i*m + j]` is the best score of the first `i+1` characters of the term
  // ending with a match of the `i`-th character at the `j`-th position, and
  // `M[i*m + j]` is the best score of these ending at or before that position.
  const D = new Float64Array(n*m)
  const M = new Float64Array(n*m)

  for (let i = 0; i < n; i++) {
    let prev_score = -Infinity
    const gap_score = i == n - 1 ? SCORE_GAP_TRAILING : SCORE_GAP_INNER
    for (let j = 0; j < m; j++) {
      const k = i*m + j
      if (matches(i, j)) {
        let score = -Infinity
        if (i == 0) {
          score = j*SCORE_GAP_LEADING + bonus(j)
        } else if (j > 0) {
          const prev = (i - 1)*m + (j - 1)
          score = max(M[prev] + bonus(j), D[prev] + SCORE_MATCH_CONSECUTIVE)
        }
        D[k] = score
        M[k] = prev_score = max(score, prev_score + gap_score)
      } else {
        D[k] = -Infinity
        M[k] = prev_score = prev_score + gap_score
      }
    }
  }

  const score = M[n*m - 1]
  if (!positions) {
    return {score, positions: []}
  }

  // Backtrack, preferring consecutive matches when scores are equal.
  const result = new Array<number>(n)
  let match_required = false
  for (let i = n - 1, j = m - 1; i >= 0; i--) {
    for (; j >= 0; j--) {
      const k = i*m + j
      if (D[k] != -Infinity && (match_required || D[k] == M[k])) {
        // If this match is part of a run of consecutive matches, the
        // previous character of the term has to match the previous one.
        match_required = i > 0 && j > 0 && M[k] == D[(i - 1)*m + (j - 1)] + SCORE_MATCH_CONSECUTIVE
        result[i] = j--
        break
      }
    }
  }
  return {score, positions: result}
}
