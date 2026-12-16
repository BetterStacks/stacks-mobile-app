import {fileRoute, fileViewerUrl, isOfficeUpload, officeKind, officeKindOf} from '../officeDocs';

describe('office document helpers', () => {
	it('knows office files by extension, in any case, ignoring the query', () => {
		expect(officeKindOf('Deck.PPTX')).toBe('slides');
		expect(officeKindOf('report.docx')).toBe('word');
		expect(officeKindOf('old.doc')).toBe('word');
		expect(officeKindOf('show.ppsx')).toBe('slides');
		expect(officeKindOf('budget.xls')).toBe('sheet');
		expect(officeKindOf('data.ods')).toBe('sheet');
		expect(officeKindOf('rows.csv')).toBe('sheet');
		expect(officeKindOf('rows.tsv')).toBe('sheet');
		expect(officeKindOf('https://s3.example.com/u/1/deck.pptx?X-Amz-Signature=abc#p2')).toBe('slides');
	});
	it('knows office files by MIME type', () => {
		expect(officeKindOf('application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('slides');
		expect(officeKindOf('text/csv; charset=utf-8')).toBe('sheet');
		expect(officeKindOf('application/msword')).toBe('word');
	});
	it('leaves PDFs, images and the rest alone', () => {
		expect(officeKindOf('paper.pdf')).toBeNull();
		expect(officeKindOf('photo.jpg')).toBeNull();
		expect(officeKindOf('https://example.com/docx')).toBeNull();
		expect(officeKindOf('')).toBeNull();
		expect(officeKindOf(undefined)).toBeNull();
		expect(officeKindOf('application/pdf')).toBeNull();
	});
	it('takes the first candidate that is an office file', () => {
		expect(officeKind(null, 'Quarterly numbers', 'https://cdn/x/q.xlsx')).toBe('sheet');
		expect(officeKind('a.pdf', 'b.docx')).toBe('word');
		expect(officeKind()).toBeNull();
	});
	it('only uploads count', () => {
		expect(isOfficeUpload({is_uploaded_file: true, title: 'deck.pptx'})).toBe(true);
		expect(isOfficeUpload({is_uploaded_file: true, title: 'Deck', uploaded_file: {filename: 'deck.pptx'}})).toBe(true);
		expect(isOfficeUpload({is_uploaded_file: true, title: 'scan.pdf'})).toBe(false);
		expect(isOfficeUpload({is_uploaded_file: false, target_url: 'https://example.com/a.docx'})).toBe(false);
		expect(isOfficeUpload({target_url: 'https://example.com/a.docx'})).toBe(false);
	});
	it('builds the viewer address with the token and theme', () => {
		expect(fileViewerUrl('2996582', 'tok', false)).toBe('https://app.betterstacks.com/file?itemId=2996582&gqlToken=tok&theme=light');
		expect(fileViewerUrl('1', 'tok', true)).toMatch(/&theme=dark$/);
	});
	it('routes to the viewer screen', () => {
		expect(fileRoute(42)).toEqual({pathname: '/file/[id]', params: {id: '42'}});
		expect(fileRoute('42', 'deck.pptx')).toEqual({pathname: '/file/[id]', params: {id: '42', title: 'deck.pptx'}});
	});
});

describe('openSaveOrDocument', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const {openSaveOrDocument} = require('../navigation/openSave');
	it('sends office uploads to the viewer and the rest to the detail screen', () => {
		const push = jest.fn();
		expect(openSaveOrDocument({push}, {id: 7, is_uploaded_file: true, title: 'deck.pptx'})).toBe(true);
		expect(push).toHaveBeenLastCalledWith({pathname: '/file/[id]', params: {id: '7', title: 'deck.pptx'}});
		openSaveOrDocument({push}, {id: 8, is_uploaded_file: true, title: 'scan.pdf'});
		expect(push).toHaveBeenLastCalledWith({pathname: '/save/[id]', params: {id: '8'}});
		openSaveOrDocument({push}, {id: 9, target_url: 'https://example.com/a.xlsx'});
		expect(push).toHaveBeenLastCalledWith({pathname: '/save/[id]', params: {id: '9'}});
		expect(openSaveOrDocument({push}, {id: ''})).toBe(false);
	});
});
