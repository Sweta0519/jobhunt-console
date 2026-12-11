import test from 'node:test'
import assert from 'node:assert/strict'
import { outcomeLine, stageLabel, roundsReached } from './queries.ts'

const base = { status: 'applied', interviewed: false, interview_rounds: 0, outcome_at: null, applied_at: '2026-10-01' }
const J = (o) => ({ ...base, ...o })

test('stageLabel', () => {
  assert.equal(stageLabel(0), '')
  assert.equal(stageLabel(1), 'Round 1 (screen)')
  assert.equal(stageLabel(3), 'Round 3')
})
test('roundsReached treats interviewed with 0 rounds as 1', () => {
  assert.equal(roundsReached({ interviewed: true, interview_rounds: 0 }), 1)
  assert.equal(roundsReached({ interviewed: false, interview_rounds: 2 }), 2)
  assert.equal(roundsReached({ interviewed: null }), 0)
})
test('rejected lines', () => {
  assert.match(outcomeLine(J({ status: 'rejected', interview_rounds: 2, outcome_at: '2026-10-20' })), /^Rejected after round 2 20 Oct · applied 1 Oct$/)
  assert.match(outcomeLine(J({ status: 'rejected' })), /^Rejected at application · applied 1 Oct$/)
  assert.match(outcomeLine(J({ status: 'rejected', interviewed: true })), /^Rejected after round 1/)
})
test('interviewing line', () => {
  assert.match(outcomeLine(J({ status: 'interview', interview_rounds: 2, outcome_at: '2026-10-20' })), /^Interviewing, round 2, last step 20 Oct · applied 1 Oct$/)
  assert.match(outcomeLine(J({ status: 'interview' })), /^Interviewing · applied/)
})
