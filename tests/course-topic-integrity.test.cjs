'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const bank = json('data/questions.json');
const labels = json('data/topic-labels.json');
const index = json('data/similar-groups.json');
const support = json('data/lesson-support.json');
const topics = new Set(bank.questions.map(q => q.topic));

const fixedTopicPrefixes = [
  'Comportamenti per prevenire incidenti stradali; comportamento in caso di incidente stradale; peculiarità della guida di',
  'Norme sulla circol. dei veicoli; pos. dei veicoli sulla carreggiata; cambio di direz. di corsia (svolta); comp. in presenza di',
  'Patenti di guida; documenti di circolazione del veicolo; obbligo verso funzionari ed agenti; sistema sanzionatorio; patente a'
];

test('startup topic labels exactly match the question bank, including formerly truncated topic names', () => {
  assert.equal(topics.size, 25);
  assert.deepEqual(new Set(Object.keys(labels)), topics);
  for (const topic of topics) {
    assert.equal(labels[topic].it, topic);
    assert.ok(typeof labels[topic].ar === 'string' && labels[topic].ar.trim());
  }
  for (const prefix of fixedTopicPrefixes) {
    assert.equal([...topics].filter(topic => topic.startsWith(prefix) && topic.length > prefix.length).length, 1);
    assert.equal(Object.hasOwn(labels, prefix), false);
  }
  for (const lesson of Object.values(support.lessons)) {
    for (const topic of lesson.bank_topics || []) assert.ok(topics.has(topic), topic);
  }
});

test('similar groups satisfy the same topic and membership checks used by app startup', () => {
  const byId = new Map(bank.questions.map(question => [Number(question.id), question]));
  const grouped = new Set();
  assert.equal(index.schema_version, 2);
  assert.equal(index.method.clustering, 'complete-link');
  assert.equal(index.question_count, bank.questions.length);
  assert.equal(index.group_count, index.groups.length);
  for (const group of index.groups) {
    assert.ok(group.id && labels[group.topic], group.id);
    assert.ok(Array.isArray(group.question_ids) && group.question_ids.length >= 2, group.id);
    assert.ok(group.question_ids.includes(group.representative_id), group.id);
    assert.ok(Number.isFinite(group.minimum_pair_similarity) && group.minimum_pair_similarity >= index.method.minimum_sequence_similarity, group.id);
    assert.ok(Number.isInteger(group.maximum_changed_tokens) && group.maximum_changed_tokens <= index.method.maximum_changed_tokens, group.id);
    for (const rawId of group.question_ids) {
      const id = Number(rawId);
      assert.equal(byId.get(id)?.topic, group.topic, `${group.id}: ${id}`);
      assert.equal(grouped.has(id), false, `${group.id}: duplicate ${id}`);
      grouped.add(id);
    }
  }
  assert.equal(grouped.size, index.grouped_question_count);
});

test('course index generator uses the exact same topic keys without regenerating lesson content', () => {
  const code = "import ast,json; p=ast.parse(open('scripts/build_course_index.py',encoding='utf-8').read()); a=next(n.value for n in p.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='TOPIC_AR' for t in n.targets)); print(json.dumps(list(ast.literal_eval(a)),ensure_ascii=False))";
  const result = spawnSync('python3', ['-c', code], {cwd: root, encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(new Set(JSON.parse(result.stdout)), topics);
});

test('backup and cloud synchronization retain counts under the full topic names', async () => {
  const backup = await import(path.join(root, 'src/progress-backup.mjs'));
  const cloud = await import(path.join(root, 'src/cloud-progress.mjs'));
  const correctedTopics = fixedTopicPrefixes.map(prefix => [...topics].find(topic => topic.startsWith(prefix) && topic.length > prefix.length));
  const correct = Object.fromEntries(correctedTopics.map((topic, i) => [topic, i + 2]));
  const total = Object.fromEntries(correctedTopics.map((topic, i) => [topic, i + 4]));
  const state = {topicCorrect: correct, topicTotal: total};
  const context = {questionIds: new Set(), lessonKeys: new Set(), sourceCheckIds: new Set(), topics: new Set(Object.keys(labels))};
  const restored = backup.restoreProgressBackup(JSON.parse(backup.createProgressBackup(state)), context);
  const validated = cloud.validateCloudProgress(cloud.createCloudProgress(state), context);
  const merged = cloud.mergeCloudProgress({}, cloud.createCloudProgress(state), context);
  for (const actual of [restored, validated, merged]) {
    assert.deepEqual({...actual.topicCorrect}, correct);
    assert.deepEqual({...actual.topicTotal}, total);
  }
});
