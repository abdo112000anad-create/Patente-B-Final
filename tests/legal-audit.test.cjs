const test = require('node:test');
const assert = require('node:assert/strict');

let audit;
test.before(async () => {
  audit = await import('../scripts/legal-audit.mjs');
});

test('extracts readable article text while excluding navigation and scripts', () => {
  const html = '<html><body><nav>noise navigation</nav><main><h1>Art. 126-bis</h1><p>All’atto del rilascio della patente viene attribuito un punteggio di venti punti.</p></main><script>secretShouldNotAppear()</script></body></html>';
  const text = audit.extractOfficialText(html);
  assert.match(text, /Art\. 126-bis/u);
  assert.match(text, /rilascio della patente/u);
  assert.doesNotMatch(text, /noise navigation|secretShouldNotAppear/u);
});

test('compares normalized informative token coverage against the 80% threshold', () => {
  const result = audit.calculateCoverage(
    'Il conducente deve mantenere una distanza di sicurezza dal veicolo che precede.',
    'Durante la marcia, il conducente deve mantenere distanza sicurezza rispetto al veicolo che precede.'
  );
  assert.equal(result.expectedTokens.length > 0, true);
  assert.equal(result.coverage >= 0.8, true);
  assert.equal(audit.statusForCoverage(result.coverage), 'مطابقة');
});

test('classifies a fetched page with insufficient matching text as a mismatch', async () => {
  const entry = {
    id: 901, topic: 'test', article: 'Art. 1', textIt: 'obbligo delle cinture sicurezza veicoli',
    sources: [{name: 'ACI', url: 'https://aci.gov.it/codice-della-strada/art-1/', reference: 'Art. 1'}]
  };
  const result = await audit.auditEntry(entry, {
    fetchImpl: async () => ({ok: true, status: 200, text: async () => '<main><p>controllo tecnico periodicità revisione</p></main>'})
  });
  assert.equal(result.status, 'اختلاف');
  assert.equal(result.httpStatus, 200);
  assert.equal(result.coverage < 0.8, true);
});

test('classifies failed retrieval or an unextractable page as unverifiable', async () => {
  const entry = {
    id: 902, topic: 'test', article: 'Art. 1', textIt: 'obbligo delle cinture sicurezza veicoli',
    sources: [{name: 'ACI', url: 'https://aci.gov.it/codice-della-strada/art-1/', reference: 'Art. 1'}]
  };
  const unavailable = await audit.auditEntry(entry, {
    fetchImpl: async () => ({ok: false, status: 503, text: async () => 'unavailable'})
  });
  assert.equal(unavailable.status, 'تعذر التحقق');

  const empty = await audit.auditEntry(entry, {
    fetchImpl: async () => ({ok: true, status: 200, text: async () => '<html><head><script>clientOnly()</script></head><body><nav>navigation</nav></body></html>'})
  });
  assert.equal(empty.status, 'تعذر التحقق');
});

test('follows redirects only when the destination remains an official HTTPS host', async () => {
  const entry = {
    id: 904, topic: 'test', article: 'Art. 1', textIt: 'obbligo cinture sicurezza veicoli',
    sources: [{name: 'ACI', url: 'https://aci.gov.it/codice-della-strada/art-1/', reference: 'Art. 1'}]
  };
  const visited = [];
  const result = await audit.auditEntry(entry, {
    fetchImpl: async url => {
      visited.push(url);
      if (visited.length === 1) {
        return {ok: false, status: 301, headers: {get: () => 'https://www.aci.gov.it/codice-della-strada/art-1/'}, text: async () => ''};
      }
      return {ok: true, status: 200, text: async () => '<main><p>obbligo cinture sicurezza veicoli</p></main>'};
    }
  });
  assert.equal(visited.length, 2);
  assert.equal(result.status, 'مطابقة');
  assert.equal(result.sourceUrl, 'https://www.aci.gov.it/codice-della-strada/art-1/');
});

test('rejects redirects outside the official HTTPS allowlist', async () => {
  const entry = {
    id: 905, topic: 'test', article: 'Art. 1', textIt: 'obbligo cinture sicurezza veicoli',
    sources: [{name: 'ACI', url: 'https://aci.gov.it/codice-della-strada/art-1/', reference: 'Art. 1'}]
  };
  let calls = 0;
  const result = await audit.auditEntry(entry, {
    fetchImpl: async () => {
      calls += 1;
      return {ok: false, status: 302, headers: {get: () => 'https://example.org/offline-copy'}, text: async () => ''};
    }
  });
  assert.equal(calls, 1);
  assert.equal(result.status, 'تعذر التحقق');
  assert.equal(result.httpStatus, 302);
  assert.match(result.attempts[0].error, /خارج نطاق/u);
});

test('rejects non-HTTPS and non-official hosts without fetching them', async () => {
  const entry = {
    id: 903, topic: 'test', article: 'Art. 1', textIt: 'obbligo delle cinture sicurezza veicoli',
    sources: [{name: 'example', url: 'https://example.com/article', reference: 'Art. 1'}]
  };
  let called = false;
  const result = await audit.auditEntry(entry, {fetchImpl: async () => { called = true; throw new Error('should not fetch'); }});
  assert.equal(called, false);
  assert.equal(result.status, 'تعذر التحقق');
});
