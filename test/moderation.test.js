import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';

const testUrl = process.env.RADPROT_TEST_DATABASE_URL;

test('legacy data survives migrations and simultaneous approvals publish once', { skip: !testUrl }, async t => {
  const target = new URL(testUrl);
  assert.ok(['localhost', '127.0.0.1'].includes(target.hostname) && (target.pathname === '/radprot_workbench'
    || (target.port === '55473' && /^\/radprot_formsqa_\d+_\d+$/.test(target.pathname))),
    'Integration tests require an isolated local test database');
  const admin = new pg.Pool({ connectionString: testUrl });
  const schema = 'test_' + randomBytes(6).toString('hex');
  await admin.query('CREATE SCHEMA ' + schema);
  const db = new pg.Pool({ connectionString: testUrl, options: '-c search_path=' + schema });
  t.after(async () => {
    await db.end();
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    await admin.end();
  });
  await db.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await db.query("INSERT INTO substances (name) VALUES ('Старое вещество')");
  await db.query('INSERT INTO experiments (substance_id) VALUES (1)');
  await migrate(db);
  await migrate(db);
  assert.equal((await db.query('SELECT count(*)::int AS total FROM schema_migrations')).rows[0].total, 3);
  assert.equal((await db.query('SELECT count(*)::int AS total FROM experiments')).rows[0].total, 1);

  const reviewed = [];
  const password = 'mock password for integration test';
  const app = createApp({
    database: db,
    moderator: { username: 'test-moderator', passwordHash: await hashPassword(password) },
    enabled: () => true,
    extract: async reference => ({
      substance_name: 'Из публикации', organism_name: reference.endsWith('/124/') ? '' : 'Модель А', radiation_type: 'Гамма',
      reference, fid: 1.1, notes: 'Исходный комментарий',
    }),
    review: async submission => {
      reviewed.push(submission.revision);
      await db.query(`INSERT INTO ai_reviews (experiment_request_id, submission_revision, decision)
        VALUES ($1,$2,'needs_human_review')`, [submission.id, submission.revision]);
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, cookie) => fetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const post = (path, form, cookie, origin = base) => fetch(base + path, {
    method: 'POST', redirect: 'manual', body: new URLSearchParams(form),
    headers: cookie ? { origin, cookie } : { origin },
  });

  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/admin/submissions')).headers.get('location'), '/admin/login');
  assert.equal((await post('/admin/submissions/1/approve', {})).status, 401);
  const login = await post('/admin/login', { username: 'test-moderator', password });
  assert.equal(login.status, 303);
  assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/i);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const page = await get('/admin/submissions', cookie).then(res => res.text());
  const csrf = page.match(/name="csrf" value="([^"]+)"/)[1];
  assert.equal((await post('/admin/logout', { csrf }, cookie, 'https://example.org')).status, 403);
  const submission = {
    substance_name: 'Вещество А', organism_name: 'Модель А', radiation_type: 'Гамма',
    reference: 'https://pubmed.ncbi.nlm.nih.gov/123/', fid: '1.1',
    notes: '', clearance: '', protector_dose: '', half_life_hours: '', ld50_mgkg: '',
  };
  await t.test('extraction previews complete and partial drafts without enqueuing or losing manual edits', async () => {
    const manual = { publication_url: submission.reference, substance_name: 'Ручной ввод', notes: 'Моя правка' };
    const preview = await post('/submit/from-url', manual);
    assert.equal(preview.status, 200);
    const html = await preview.text();
    assert.match(html, /Черновик заявки/);
    assert.match(html, /value="Ручной ввод"/);
    assert.match(html, /value="Модель А"/);
    assert.match(html, /Моя правка<\/textarea>/);
    const partial = await post('/submit/from-url', { ...manual, publication_url: 'https://pubmed.ncbi.nlm.nih.gov/124/',
      fid: '1,ошибка', notes: '', draft_fields: 'notes' });
    assert.equal(partial.status, 200);
    const partialHtml = await partial.text();
    assert.match(partialHtml, /value="1,ошибка"/);
    assert.match(partialHtml, /name="organism_name" aria-invalid="true"/);
    assert.doesNotMatch(partialHtml, /Исходный комментарий/);
    const invalid = await post('/submit/from-url', { ...manual, publication_url: 'https://example.org/paper' });
    assert.equal(invalid.status, 400);
    assert.match(await invalid.text(), /value="Ручной ввод"/);
    const limited = await post('/submit/from-url', manual);
    assert.equal(limited.status, 429);
    assert.match(await limited.text(), /Моя правка/);
    assert.deepEqual(reviewed, []);
    assert.equal((await db.query('SELECT count(*)::int n FROM experiment_requests')).rows[0].n, 0);
  });
  const bad = await post('/submit', { ...submission, fid: '-1' });
  assert.equal(bad.status, 400);
  const invalidHtml = await bad.text();
  assert.match(invalidHtml, /name="fid" aria-invalid="true" aria-describedby="entry-fid-help entry-fid-error"[^>]*value="-1"/);
  assert.match(invalidHtml, /id="entry-fid-error"/);
  assert.equal((await post('/submit', submission)).headers.get('location'), '/submit/thanks');
  assert.equal((await post('/admin/submissions/1/approve', {}, cookie)).status, 403);
  await t.test('editing FID 1.1 to 1.2 cannot publish the saved 1.1', async () => {
    const changed = { ...submission, fid: '1.2', csrf, revision: '1' };
    const queue = await get('/admin/submissions', cookie).then(res => res.text());
    assert.match(queue, /<form id="request-1-form"[^>]*action="\/admin\/submissions\/1\/update"/);
    assert.match(queue, /<button form="request-1-form"[^>]*formaction="\/admin\/submissions\/1\/approve"/);
    const blocked = await post('/admin/submissions/1/approve', changed, cookie);
    assert.equal(blocked.status, 409);
    const feedback = await blocked.text();
    assert.match(feedback, /несохранённые изменения/);
    assert.match(feedback, /value="1.2"/);
    assert.equal((await db.query('SELECT fid FROM experiment_requests WHERE id=1')).rows[0].fid, '1.1');
    assert.equal((await db.query('SELECT count(*)::int n FROM experiments WHERE request_id=1')).rows[0].n, 0);
    const invalid = await post('/admin/submissions/1/update', { ...changed, fid: '1,xyz' }, cookie);
    assert.equal(invalid.status, 400);
    assert.match(await invalid.text(), /name="fid" aria-invalid="true"[^>]*value="1,xyz"/);
    assert.equal((await post('/admin/submissions/1/update', changed, cookie)).status, 303);
  });
  assert.equal((await post('/admin/submissions/1/approve', { ...submission, csrf, revision: '1' }, cookie)).status, 409);
  const updatedPage = await get('/admin/submissions', cookie).then(res => res.text());
  const revision = updatedPage.match(/name="revision" value="([^"]+)"/)[1];
  assert.equal(revision, '2');
  const approved = { ...submission, fid: '1.2', csrf, revision };
  // A review for revision 1 must not unlock revision 2 during rechecking.
  await db.query('DELETE FROM ai_reviews WHERE experiment_request_id=1 AND submission_revision=2');
  assert.equal((await post('/admin/submissions/1/approve', approved, cookie)).status, 409);
  await db.query("INSERT INTO ai_reviews (experiment_request_id, submission_revision, decision) VALUES (1,2,'needs_human_review')");
  const approvals = await Promise.all([
    post('/admin/submissions/1/approve', approved, cookie),
    post('/admin/submissions/1/approve', approved, cookie),
  ]);
  assert.deepEqual(approvals.map(response => response.status).sort(), [303, 409]);
  assert.equal((await post('/admin/submissions/1/reject', approved, cookie)).status, 409);
  assert.equal((await post('/admin/submissions/1/update', approved, cookie)).status, 409);
  assert.deepEqual(reviewed, [1, 2]);
  const requests = await db.query('SELECT status, moderated_by FROM experiment_requests');
  assert.deepEqual(requests.rows, [{ status: 'APPROVED', moderated_by: 'test-moderator' }]);
  const published = await db.query('SELECT request_id, fid FROM experiments ORDER BY id');
  assert.deepEqual(published.rows, [{ request_id: null, fid: null }, { request_id: '1', fid: '1.2' }]);
  await db.query('INSERT INTO experiments (substance_id) SELECT 1 FROM generate_series(1, 40)');
  const query = new URLSearchParams({ q: 'Старое', substance: 'вещество' });
  const firstPage = await get('/?' + query).then(res => res.text());
  const rowCount = html => Array.from(html.matchAll(/<tr class="experiment-row"/g)).length;
  assert.equal(rowCount(firstPage), 40);
  const nextUrl = firstPage.match(/rel="next" href="([^"]+)"/)[1].replaceAll('&amp;', '&');
  const secondPage = await get(nextUrl).then(res => res.text());
  assert.equal(rowCount(secondPage), 1);
  const facets = new URLSearchParams({ model: 'Модель А', radiation: 'Гамма', metric: 'fid' });
  const filtered = await get('/?' + facets).then(res => res.text());
  assert.equal(rowCount(filtered), 1);
  assert.match(filtered, /Найдено|1–1 из 1/);
  facets.set('metric', 'ld50');
  const empty = await get('/?' + facets).then(res => res.text());
  assert.equal(rowCount(empty), 0);
  assert.match(empty, /Ничего не найдено/);
  const measurements = await db.query(`
    INSERT INTO experiments (substance_id, fid, ld50_mgkg, half_life_hours)
    VALUES (1, 2, 100, 10), (1, 10, 20, 2) RETURNING id
  `);
  const [smaller, larger] = measurements.rows.map(row => row.id);
  const displayedIds = html => [...html.matchAll(/class="compound-cell"[^>]*><a href="\/radioprotectors\/(\d+)"/g)]
    .map(match => match[1]);
  const ranked = await get('/?q=' + encodeURIComponent('Старое') + '&sort=fid_desc').then(res => res.text());
  assert.deepEqual(displayedIds(ranked).slice(0, 2), [larger, smaller]);
  assert.match(ranked, /aria-sort="descending"/);
  assert.match(ranked.match(/rel="next" href="([^"]+)"/)[1], /sort=fid_desc/);
  const feedParams = new URLSearchParams({ q: 'Старое', sort: 'fid_desc', view: 'feed', page: '2' });
  const feedResponse = await get('/?' + feedParams);
  const viewCookie = feedResponse.headers.get('set-cookie').split(';')[0];
  assert.equal(viewCookie, 'radprot_view=feed');
  const feed = await feedResponse.text();
  assert.equal(rowCount(feed), 40);
  assert.deepEqual(displayedIds(feed).slice(0, 2), [larger, smaller]);
  assert.doesNotMatch(feed, /class="pagination"/);
  assert.match(feed, /name="view" value="feed"/);
  const nextBatch = feed.match(/class="button button-secondary feed-more" href="([^\"]+)"/)[1].replaceAll('&amp;', '&');
  const nextFeed = await get(nextBatch, viewCookie).then(res => res.text());
  const fragment = await get(nextBatch.replace('/?', '/catalog/rows?')).then(res => res.json());
  assert.equal(rowCount(nextFeed), 3);
  assert.equal(rowCount(fragment.html), 3);
  assert.equal(fragment.hasNext, false);
  assert.deepEqual(displayedIds(fragment.html), displayedIds(nextFeed));
  assert.equal(new Set([...displayedIds(feed), ...displayedIds(fragment.html)]).size, 43);
  assert.equal(rowCount(await get('/', viewCookie).then(res => res.text())), 40);
  assert.equal(rowCount(await get('/?page=2', viewCookie).then(res => res.text())), 4);
  feedParams.set('view', 'pages');
  const pagesResponse = await get('/?' + feedParams, viewCookie);
  assert.match(pagesResponse.headers.get('set-cookie'), /^radprot_view=pages;/);
  assert.equal(rowCount(await pagesResponse.text()), 3);
  const ascending = await get('/?q=' + encodeURIComponent('Старое') + '&sort=fid_asc').then(res => res.text());
  assert.deepEqual(displayedIds(ascending).slice(0, 2), [smaller, larger]);
  const byLd50 = await get('/?sort=ld50_desc&metric=ld50').then(res => res.text());
  assert.deepEqual(displayedIds(byLd50), [smaller, larger]);
  const byHalfLife = await get('/?sort=half_life_asc&metric=half_life').then(res => res.text());
  assert.deepEqual(displayedIds(byHalfLife), [larger, smaller]);
  const preview = await get(`/radioprotectors/${larger}?preview=1`).then(res => res.json());
  assert.equal(preview.title, 'Старое вещество');
  assert.match(preview.html, new RegExp(`<option value="${larger}" selected>`));
  assert.match(preview.html, new RegExp(`<option value="${smaller}">`));
  assert.doesNotMatch(preview.html, /<option value="2">/);
  assert.match(preview.html, /FID<\/dt><dd class="measure">10<\/dd>/);
  assert.match(preview.html, /Нет данных/);
  const sourcePreview = await get('/radioprotectors/2?preview=1').then(res => res.json());
  assert.match(sourcePreview.html, /PMID 123/);
  assert.doesNotMatch(sourcePreview.html, /preview-select/);
  assert.equal((await get('/radioprotectors/999999?preview=1')).status, 404);
  await t.test('field evidence survives draft, explicit submission, moderation and publication', async () => {
    const fields = { ...submission, protector_dose: '25 mg/kg' };
    const quote = 'A single dose of 25 mg/kg was given. FID was 1.1.';
    const evidence = { protector_dose: {value:fields.protector_dose,quote}, fid:{value:1.1,quote} };
    const previewServer = createApp({ database:db,enabled:()=>true,extract:async()=>({...fields,evidence}) }).listen(0,'127.0.0.1');
    await once(previewServer,'listening');
    let token;
    try {
      const origin = 'http://127.0.0.1:' + previewServer.address().port;
      const form = await fetch(origin+'/submit/from-url',{method:'POST',headers:{origin},
        body:new URLSearchParams({publication_url:fields.reference})});
      assert.equal(form.status,200);
      const html = await form.text();
      assert.match(html,/Цитаты по полям/);
      token = html.match(/name="evidence_token" value="([^"]+)"/)[1];
    } finally { await new Promise(resolve=>previewServer.close(resolve)); }
    assert.equal((await post('/submit',{...fields,evidence_token:'bad-token'})).status,409);
    const changed = await post('/submit',{...fields,fid:'3.1',evidence_token:token});
    assert.equal(changed.status,409);
    assert.match(await changed.text(),/value="3.1"/);
    assert.equal((await db.query('SELECT count(*)::int n FROM experiment_requests')).rows[0].n,1);
    assert.equal((await post('/submit',{...fields,evidence_token:token})).status,303);
    const saved = (await db.query('SELECT * FROM experiment_requests WHERE id=2')).rows[0];
    assert.deepEqual(saved.extraction_evidence.fields,evidence);
    assert.match(await get('/admin/submissions',cookie).then(r=>r.text()),/Цитаты по полям/);
    const revised = {...fields, fid:'1.2',csrf,revision:'1'};
    assert.equal((await post('/admin/submissions/2/update',revised,cookie)).status,303);
    assert.equal((await post('/admin/submissions/2/approve',{...revised,revision:'2'},cookie)).status,303);
    const retained = (await db.query('SELECT extraction_evidence FROM experiment_requests WHERE id=2')).rows[0].extraction_evidence;
    assert.deepEqual(Object.keys(retained.fields),['protector_dose']);
    const id = (await db.query('SELECT id FROM experiments WHERE request_id=2')).rows[0].id;
    assert.match(await get('/radioprotectors/'+id).then(r=>r.text()),/Цитаты по полям \(1\)/);
  });
  await t.test('independent group forms require an explicit submission and preserve only the selected observations', async () => {
    const reference = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC99999999/';
    const rows=['15','30'].map((dose,i)=>{
      const notes=dose+' mg/kg before irradiation';
      const quote=notes+' had DRF '+(i ? '1.35' : '1.12');
      const raw = i ? '42.73 ± 2.64' : '16.89 ± 3.40';
      return {...submission,reference,notes,protector_dose:dose+' mg/kg',fid:null,
        evidence:{notes:{value:notes,quote},protector_dose:{value:dose+' mg/kg',quote}},
        outcomes:[{kind:'drf',unit:'1',endpoint:'DRF',value:i?'1.35':'1.12',quote,group:notes,sentence:1}],
        tableCondition:{group:notes,exposure:'2 Gy',time:''},
        tableObservations:[{value:raw.split(' ')[0],unit:'%',
          group:{row:[{row:i+2,column:1,text:notes}],column:[{row:1,column:2,text:'Survival (%)'}]},
          origin:{raw,pmcid:'PMC99999999',tableId:'T1',url:reference+'#T1',row:i+2,column:2,headings:['Survival (%)']}}]};
    });
    const chooser=createApp({database:db,enabled:()=>true,extract:async()=>rows}).listen(0,'127.0.0.1');
    await once(chooser,'listening');
    const count=async()=>(await db.query('SELECT count(*)::int n FROM experiment_requests')).rows[0].n;
    const before=await count();
    const origin='http://127.0.0.1:'+chooser.address().port;
    try {
      const response=await fetch(origin+'/submit/from-url',{method:'POST',headers:{origin},
        body:new URLSearchParams({publication_url:reference,notes:'Ручное замечание'})});
      assert.equal(response.status,200);
      const list=await response.text();
      assert.match(list,/Ручное замечание/);
      const tokens=[...list.matchAll(/name="evidence_token" value="([^"]+)"/g)].map(m=>m[1]);
      assert.equal(tokens.length,2);
      for(const [i,token] of tokens.entries()){
        const part=await post('/submit/draft',{evidence_token:token});
        assert.equal(part.status,200);
        const html=await part.text();
        assert.match(html,new RegExp(rows[i].outcomes[0].value));
        assert.ok(!html.includes(rows[1-i].outcomes[0].value));
        assert.ok(html.includes(rows[i].tableObservations[0].origin.raw));
        assert.ok(!html.includes(rows[1-i].tableObservations[0].origin.raw));
        assert.ok(html.includes(reference+'#T1'));
        assert.ok(!html.includes('Ручное замечание'));
      }
      assert.equal((await post('/submit/draft',{evidence_token:'altered'})).status,400);
      assert.equal(await count(),before);
      const selected={...submission,reference,notes:rows[1].notes,protector_dose:rows[1].protector_dose,fid:'',evidence_token:tokens[1]};
      assert.equal((await post('/submit',selected)).status,303);
      const stored=(await db.query('SELECT * FROM experiment_requests ORDER BY id DESC LIMIT 1')).rows[0];
      assert.equal(stored.status,'PENDING');
      assert.deepEqual(stored.extraction_evidence.outcomes,rows[1].outcomes);
      assert.deepEqual(stored.extraction_evidence.tableObservations,rows[1].tableObservations);
      assert.equal(await count(),before+1);
      assert.equal((await post('/admin/submissions/'+stored.id+'/approve',{...selected,csrf,revision:'1'},cookie)).status,303);
      const experiment=(await db.query('SELECT id FROM experiments WHERE request_id=$1',[stored.id])).rows[0];
      const published = await get('/radioprotectors/'+experiment.id).then(r=>r.text());
      assert.match(published,/DRF · 1.35/);
      assert.ok(published.includes(reference+'#T1'));
    } finally {await new Promise(resolve=>chooser.close(resolve));}
  });
  assert.equal((await post('/admin/logout', { csrf }, cookie)).status, 303);
  assert.equal((await get('/admin/submissions', cookie)).status, 302);
});
