import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const typesPath = 'src/integrations/supabase/types.ts';

// Check each named relation, not an unrelated occurrence of "never" anywhere
// in the generated file. These are conservative client types, not RLS proof.
function relation(source, name) {
  const matches = [...source.matchAll(new RegExp('^      ' + name + ': \\{[\\s\\S]*?^      \\}', 'gm'))];
  assert.equal(matches.length, 1, name + ' must have exactly one definition');
  return matches[0][0];
}
function fields(block, kind) {
  const match = block.match(new RegExp('^        ' + kind + ': \\{([\\s\\S]*?)^        \\}', 'm'));
  assert.ok(match, kind + ' fields missing');
  return [...match[1].matchAll(/^          (\w+)\??:/gm)].map(m => m[1]).sort();
}
function noWrites(block) {
  assert.match(block, /^        Insert: never$/m);
  assert.match(block, /^        Update: never$/m);
}

test('Services read-only views and immutable history have relation-specific write restrictions', async () => {
  const types = await read(typesPath);
  for (const name of ['service_triage_history', 'service_customer_amendment_queue',
    'service_admin_amendment_queue', 'service_request_journal']) {
    noWrites(relation(types, name));
  }
  const answers = relation(types, 'service_clarification_answers');
  assert.match(answers, /^        Update: never$/m);
  assert.deepEqual(fields(answers, 'Insert'), ['answer', 'author_id', 'question_id']);
  const amendments = relation(types, 'service_brief_amendments');
  assert.deepEqual(fields(amendments, 'Insert'), ['author_id', 'category', 'details', 'request_id', 'summary']);
  assert.match(amendments, /^        Update: \{ status\?: "pending" \| "reviewed" \}$/m);
});

test('Services amendment views preserve inherited columns and distinct participant projections', async () => {
  const types = await read(typesPath);
  for (const [name, parent, additions] of [
    ['service_customer_amendment_queue', 'service_customer_followup_queue',
      ['amendment_count', 'pending_amendment_count', 'last_amendment_reviewed_at', 'has_updates_since_check_complete']],
    ['service_admin_amendment_queue', 'service_admin_followup_queue',
      ['amendment_count', 'pending_amendment_count', 'last_amendment_submitted_at', 'needs_my_check_complete', 'needs_follow_up_complete']]
  ]) {
    assert.deepEqual(fields(relation(types, name), 'Row'),
      [...fields(relation(types, parent), 'Row'), ...additions].sort());
  }
  const customer = fields(relation(types, 'service_customer_amendment_queue'), 'Row');
  for (const key of ['internal_note', 'assigned_admin_id', 'contact_email', 'priority', 'last_amendment_submitted_at']) {
    assert.ok(!customer.includes(key), 'unexpected customer column ' + key);
  }
  assert.deepEqual(fields(relation(types, 'service_request_journal'), 'Row'),
    ['actor_id', 'detail', 'event_key', 'event_kind', 'occurred_at', 'request_id', 'stream', 'title']);
});

test('reviewed SQL retains the actual Services authorization boundary', async () => {
  const [history, clarification, amendment, journal] = await Promise.all([
    read('supabase/migrations_archive/20261123011500_service_triage_history.sql'),
    read('supabase/migrations_archive/20261123023000_service_clarifications.sql'),
    read('supabase/migrations_archive/20261123040000_service_brief_amendments.sql'),
    read('supabase/migrations_archive/20261123050000_service_request_journal.sql')
  ]);
  assert.match(history, /GRANT SELECT ON TABLE public\.service_triage_history TO authenticated/);
  assert.doesNotMatch(history, /GRANT (?:INSERT|UPDATE|DELETE) ON (?:TABLE )?public\.service_triage_history TO authenticated/);
  assert.match(clarification, /GRANT INSERT \(question_id, author_id, answer\)\s+ON public\.service_clarification_answers TO authenticated/);
  assert.doesNotMatch(clarification, /GRANT (?:UPDATE|DELETE)(?:\s*\([^)]*\))?\s+ON (?:TABLE )?public\.service_clarification_answers/);
  assert.match(amendment, /GRANT INSERT \(request_id, author_id, category, summary, details\)\s+ON public\.service_brief_amendments TO authenticated/);
  assert.match(amendment, /GRANT UPDATE \(status\) ON public\.service_brief_amendments TO authenticated/);
  for (const [sql, name] of [[amendment, 'service_customer_amendment_queue'],
    [amendment, 'service_admin_amendment_queue'], [journal, 'service_request_journal']]) {
    assert.match(sql, new RegExp('CREATE (?:OR REPLACE )?VIEW public\\.' + name + '\\s+WITH \\(security_invoker = true\\)'));
    assert.match(sql, new RegExp('GRANT SELECT ON public\\.' + name + ' TO authenticated'));
    assert.doesNotMatch(sql, new RegExp('GRANT (?:INSERT|UPDATE|DELETE)(?:\\s*\\([^)]*\\))?\\s+ON (?:TABLE )?public\\.' + name + '\\b'));
  }
});
