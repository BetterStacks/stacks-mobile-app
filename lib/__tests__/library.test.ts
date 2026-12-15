import {
	compact,
	countLabel,
	heartBadge,
	heartFlames,
	kindLabel,
	kindTabs,
	libraryRequest,
	matchesClientFilters,
	mergeUnique,
	NO_FILTERS,
	orderByFor,
	pastDateRange,
	presetStart,
	readRows,
	readSearchCounts,
	rowMeta,
	savedDate,
	searchCountsDocument,
	searchRequest,
	searchTerm,
	shortWhen,
	sortsFor,
	stackLabel,
	tileKind,
	viewVariables,
} from '../library/model';

const NOW = new Date(2026, 11, 15, 12, 0, 0); // 15 Dec 2026, local time

describe('kind mapping', () => {
	it('reads the kind from the save', () => {
		expect(tileKind({id: 1, is_user_page: true})).toBe('page');
		expect(tileKind({id: 1, is_quick_note: true})).toBe('note');
		expect(tileKind({id: 1, is_voice_note: true})).toBe('voice');
		expect(tileKind({id: 1, is_uploaded_file: true, title: 'report.PDF'})).toBe('pdf');
		expect(tileKind({id: 1, is_uploaded_file: true, target_url: 'https://cdn/x/photo.jpg?sig=1'})).toBe('image');
		expect(tileKind({id: 1, is_uploaded_file: true, title: 'notes.docx'})).toBe('file');
		expect(tileKind({id: 1, target_url: 'https://x.com/a/status/1'})).toBe('x');
		expect(tileKind({id: 1, target_url: 'https://mobile.twitter.com/a'})).toBe('x');
		expect(tileKind({id: 1, target_url: 'https://www.youtube.com/watch?v=1'})).toBe('video');
		expect(tileKind({id: 1, target_url: 'https://youtu.be/1'})).toBe('video');
		expect(tileKind({id: 1, target_url: 'https://www.linkedin.com/posts/x'})).toBe('linkedin');
		expect(tileKind({id: 1, target_url: 'https://example.com/x.com'})).toBe('article');
		expect(tileKind({id: 1, domain: 'x.com'})).toBe('x');
		expect(tileKind({id: 1})).toBe('article');
	});
	it('labels kinds the way the rows show them', () => {
		expect(kindLabel({id: 1, target_url: 'https://youtu.be/1'})).toBe('YouTube');
		expect(kindLabel({id: 1, target_url: 'https://vimeo.com/1'})).toBe('Video');
		expect(kindLabel({id: 1, target_url: 'https://x.com/a'})).toBe('X post');
		expect(kindLabel({id: 1, is_quick_note: true})).toBe('Quick note');
		expect(kindLabel({id: 1, target_url: 'https://blog.example.com/a'})).toBe('Article');
	});
});

describe('dates and hearts', () => {
	it('prefers source_saved_at over created_at', () => {
		expect(savedDate({id: 1, created_at: '2026-12-01', source_saved_at: '2024-03-02'})).toBe('2024-03-02');
		expect(savedDate({id: 1, created_at: '2026-12-01', source_saved_at: null})).toBe('2026-12-01');
		expect(savedDate({id: 1})).toBeNull();
	});
	it('says when in short words', () => {
		expect(shortWhen(new Date(2026, 11, 15, 8).toISOString(), NOW)).toBe('today');
		expect(shortWhen(new Date(2026, 11, 14, 8).toISOString(), NOW)).toBe('yesterday');
		expect(shortWhen(new Date(2026, 11, 11).toISOString(), NOW)).toBe('4 days ago');
		expect(shortWhen(new Date(2026, 11, 5).toISOString(), NOW)).toBe('last week');
		expect(shortWhen(new Date(2026, 2, 5).toISOString(), NOW)).toBe('March');
		expect(shortWhen(new Date(2024, 2, 5).toISOString(), NOW)).toBe('Mar 2024');
		expect(shortWhen('not a date', NOW)).toBe('');
	});
	it('builds the row caption: kind · date · first tag', () => {
		expect(rowMeta({id: 1, target_url: 'https://youtu.be/1', created_at: new Date(2026, 2, 3).toISOString(), tags: [' ', 'design', 'ux']}, NOW))
			.toBe('YouTube · March · design');
		expect(rowMeta({id: 1, target_url: 'https://x.com/a', created_at: new Date(2026, 5, 3).toISOString()}, NOW)).toBe('X post · June');
	});
	it('shows hearts with 🔥 at 5+ and 🔥🔥 at 50+', () => {
		expect(heartBadge(0)).toBeNull();
		expect(heartBadge(null)).toBeNull();
		expect(heartBadge(undefined)).toBeNull();
		expect(heartBadge(3)).toEqual({count: 3, flames: ''});
		expect(heartBadge(5)).toEqual({count: 5, flames: '🔥'});
		expect(heartBadge(49)).toEqual({count: 49, flames: '🔥'});
		expect(heartBadge(50)).toEqual({count: 50, flames: '🔥🔥'});
		expect(heartFlames(4)).toBe('');
		expect(heartFlames(1000)).not.toContain('✨');
	});
});

describe('sorts', () => {
	it('maps sorts to the backend orderBy values', () => {
		expect(orderByFor('newest')).toBe(3);
		expect(orderByFor('oldest')).toBe(4);
		expect(orderByFor('modified')).toBe(6);
		expect(orderByFor('az')).toBe(1);
		expect(orderByFor('loved')).toBe(7);
	});
	it('does not offer Most loved on pages', () => {
		expect(sortsFor('pages').map(s => s.key)).not.toContain('loved');
		expect(sortsFor('all').map(s => s.key)).toContain('loved');
	});
});

describe('library requests', () => {
	const base = {sort: 'newest' as const, filters: NO_FILTERS, page: 1, perPage: 30};

	it('All: links, no starred, no query, no empty workspace', () => {
		const r = libraryRequest({...base, scope: {view: 'all'}, repositoryId: ''});
		expect(r).toEqual({source: 'links', variables: {page: 1, perPage: 30, orderBy: 3}});
		expect(r.variables).not.toHaveProperty('starred');
		expect(r.variables).not.toHaveProperty('query');
		expect(r.variables).not.toHaveProperty('repositoryId');
	});
	it('passes the workspace when one is picked', () => {
		expect(libraryRequest({...base, scope: {view: 'all'}, repositoryId: '42'}).variables.repositoryId).toBe('42');
	});
	it('Inbox reads inbox_links', () => {
		expect(libraryRequest({...base, scope: {view: 'inbox'}}).source).toBe('inbox');
	});
	it('Favourites is starred: true, Files is MediaFile', () => {
		expect(libraryRequest({...base, scope: {view: 'favourites'}}).variables).toMatchObject({starred: true});
		expect(libraryRequest({...base, scope: {view: 'files'}}).variables).toMatchObject({resourceableType: 'MediaFile'});
		expect(viewVariables('all')).toEqual({});
		expect(viewVariables('inbox')).toEqual({});
	});
	it('Pages reads link_user_pages and falls back from Most loved', () => {
		const r = libraryRequest({...base, sort: 'loved', scope: {view: 'pages'}});
		expect(r.source).toBe('pages');
		expect(r.variables.orderBy).toBe(3);
	});
	it('a kind tab reads the stack, with the sort', () => {
		const r = libraryRequest({...base, sort: 'loved', scope: {view: 'all', stack: 'articles'}, repositoryId: '7'});
		expect(r).toEqual({source: 'stack', variables: {id: 'articles', page: 1, perPage: 30, orderBy: 7, repositoryId: '7'}});
	});
	it('has-note goes to the backend where it can, never as false', () => {
		expect(libraryRequest({...base, scope: {view: 'all'}}).variables).not.toHaveProperty('withNotes');
		expect(libraryRequest({...base, filters: {hasNote: true}, scope: {view: 'all'}}).variables.withNotes).toBe(true);
		expect(libraryRequest({...base, filters: {hasNote: true}, scope: {view: 'inbox'}}).variables.withNotes).toBe(true);
		expect(libraryRequest({...base, filters: {hasNote: true}, scope: {view: 'pages'}}).variables).not.toHaveProperty('withNotes');
		expect(libraryRequest({...base, filters: {hasNote: true}, scope: {view: 'all', stack: 'media'}}).variables).not.toHaveProperty('withNotes');
	});
	it('compact drops unset values', () => {
		expect(compact({a: undefined, b: null, c: '', d: 0, e: false, f: 'x'})).toEqual({d: 0, e: false, f: 'x'});
	});
});

describe('client filters', () => {
	const recent = {id: 1, created_at: new Date(2026, 11, 12).toISOString(), notes: ''};
	const old = {id: 2, created_at: new Date(2026, 5, 1).toISOString(), notes: 'why I kept it'};

	it('date presets start at the beginning of the first day', () => {
		expect(new Date(presetStart('7d', NOW)).toDateString()).toBe(new Date(2026, 11, 9).toDateString());
	});
	it('filters by date preset on the saved date', () => {
		const f = {hasNote: false, date: '30d' as const};
		expect(matchesClientFilters(recent, f, {view: 'all'}, NOW)).toBe(true);
		expect(matchesClientFilters(old, f, {view: 'all'}, NOW)).toBe(false);
		// an import saved on its source long ago counts by that date
		expect(matchesClientFilters({...recent, source_saved_at: old.created_at}, f, {view: 'all'}, NOW)).toBe(false);
	});
	it('checks has-note locally only where the backend could not', () => {
		const f = {hasNote: true};
		expect(matchesClientFilters(recent, f, {view: 'all'}, NOW)).toBe(true); // the backend already did it
		expect(matchesClientFilters(recent, f, {view: 'pages'}, NOW)).toBe(false);
		expect(matchesClientFilters(old, f, {view: 'all', stack: 'articles'}, NOW)).toBe(true);
	});
	it('stops paging once a newest-first list is past the date range', () => {
		const f = {hasNote: false, date: '30d' as const};
		expect(pastDateRange(old, f, 'newest', NOW)).toBe(true);
		expect(pastDateRange(recent, f, 'newest', NOW)).toBe(false);
		expect(pastDateRange(old, f, 'az', NOW)).toBe(false);
		expect(pastDateRange(old, NO_FILTERS, 'newest', NOW)).toBe(false);
	});
});

describe('search', () => {
	it('needs two characters', () => {
		expect(searchTerm(' a ')).toBeNull();
		expect(searchTerm('  on   boarding ')).toBe('on boarding');
	});
	it('maps chips to request variables', () => {
		expect(searchRequest({scope: 'all', query: 'q', page: 2, perPage: 30})).toEqual({source: 'links', variables: {query: 'q', page: 2, perPage: 30}});
		expect(searchRequest({scope: 'notes', query: 'q', page: 1}).variables).toMatchObject({resourceableType: 'QuickNote'});
		expect(searchRequest({scope: 'files', query: 'q', page: 1}).variables).toMatchObject({resourceableType: 'MediaFile'});
		expect(searchRequest({scope: 'pages', query: 'q', page: 1}).variables).toMatchObject({resourceableType: 'UserPage'});
		expect(searchRequest({scope: 'x', query: 'q', page: 1}).variables).toMatchObject({domain: 'x.com'});
		expect(searchRequest({scope: 'videos', query: 'q', page: 1})).toMatchObject({source: 'stack', variables: {id: 'media', query: 'q'}});
		expect(searchRequest({scope: 'articles', query: 'q', page: 1})).toMatchObject({source: 'stack', variables: {id: 'articles'}});
	});
	it('asks for every chip count in one document', () => {
		const doc = searchCountsDocument();
		expect(doc).toContain('all: links(query: $q, page: 1, perPage: $cap) { id }');
		expect(doc).toContain('notes: links(query: $q, page: 1, perPage: $cap, resourceableType: "QuickNote") { id }');
		expect(doc).toContain('videos: stack(id: "media")');
	});
	it('reads counts and tolerates a failed alias', () => {
		const counts = readSearchCounts({all: [{id: 1}, {id: 2}], videos: {id: 9, links: [{id: 1}]}, articles: null});
		expect(counts).toEqual({all: 2, videos: 1});
		expect(countLabel(100)).toBe('100+');
		expect(countLabel(7)).toBe('7');
		expect(countLabel(undefined)).toBe('');
	});
});

describe('paging', () => {
	it('keeps the first copy of each save', () => {
		expect(mergeUnique([{id: 1}, {id: '2'}], [{id: 2}, {id: 3}]).map(s => String(s.id))).toEqual(['1', '2', '3']);
	});
	it('reads rows per source; an empty page ends the list', () => {
		expect(readRows('links', {links: [{id: 1}]})).toEqual({rows: [{id: 1}], hasMore: true});
		expect(readRows('inbox', {inbox_links: []})).toEqual({rows: [], hasMore: false});
		expect(readRows('pages', {link_user_pages: [{id: 1}]}).rows).toHaveLength(1);
		expect(readRows('stack', {stack: {links: [{id: 1}]}}).rows).toHaveLength(1);
		expect(readRows('stack', {stack: null})).toEqual({rows: [], hasMore: false});
	});
});

describe('kind tabs', () => {
	const stacks = [
		{id: 3, name: 'media', slug: 'media', links_count: 4},
		{id: 1, name: 'articles', slug: 'articles', links_count: 11},
		{id: 2, name: 'jobs', slug: 'jobs', links_count: 0},
		{id: 9, name: 'Recipes', slug: 'recipes', links_count: 2},
	];
	it('keeps stacks with saves in the backend order', () => {
		expect(kindTabs(stacks).map(s => s.slug)).toEqual(['articles', 'media', 'recipes']);
		expect(kindTabs(stacks, 'jobs').map(s => s.slug)).toEqual(['articles', 'jobs', 'media', 'recipes']);
		expect(kindTabs(null)).toEqual([]);
	});
	it('labels them like the web', () => {
		expect(stackLabel({slug: 'media'})).toBe('Videos & media');
		expect(stackLabel({slug: 'recipes', name: 'recipes'})).toBe('Recipes');
	});
});
