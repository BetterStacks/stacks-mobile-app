import {publicCount, publicPageLine, publicProfileUrl, shownUrl} from '../profile';

test('the public page address', () => {
	expect(publicProfileUrl('tpl253')).toBe('https://betterstacks.com/user/tpl253');
	expect(publicProfileUrl(' ')).toBeNull();
	expect(publicProfileUrl(undefined)).toBeNull();
	expect(shownUrl('https://betterstacks.com/user/tpl253')).toBe('betterstacks.com/user/tpl253');
});

test('counts only the user\'s own public collections', () => {
	expect(publicCount(null)).toBeNull();
	expect(publicCount([{public_visible: true, owner: true}, {public_visible: true, owner: false}, {public_visible: false, owner: true}, {public_visible: true}])).toBe(2);
});

test('says what is on the page', () => {
	expect(publicPageLine(0)).toContain('Nothing on it yet');
	expect(publicPageLine(1)).toContain('1 public collection.');
	expect(publicPageLine(23)).toContain('23 public collections.');
	expect(publicPageLine(null)).toContain('collections you made public');
});
