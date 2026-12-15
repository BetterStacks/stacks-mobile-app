import {gql, type DocumentNode} from '@apollo/client';
import type {ListSource} from './model';
import {searchCountsDocument} from './model';

/**
 * GraphQL documents for the Search and Library lists (the web dashboard's lib/v2/queries.ts
 * V2_LINKS / V2_INBOX_LINKS / V2_PAGES / V2_STACK_LINKS, trimmed to what a row shows).
 *
 * heart_count and source_saved_at are newer than some backends: the lists ask for them, and if the
 * backend says it does not know one, usePagedSaves switches to the documents without them.
 */

const BASE_FIELDS = `
	id
	title
	target_url
	image_url
	favicon_url
	domain
	created_at
	updated_at
	notes
	tags
	annotations_count
	is_user_page
	user_page { id }
	is_quick_note
	is_voice_note
	is_uploaded_file
	starred
`;

const OPTIONAL_FIELDS = `
	source_saved_at
	heart_count
`;

function fields(optional: boolean) {
	return optional ? BASE_FIELDS + OPTIONAL_FIELDS : BASE_FIELDS;
}

function build(optional: boolean): Record<ListSource, DocumentNode> {
	const f = fields(optional);
	return {
		links: gql(`
			query LibraryLinks($repositoryId: ID, $page: Int, $perPage: Int, $orderBy: Int, $query: String, $domain: String, $starred: Boolean, $resourceableType: String, $withNotes: Boolean) {
				links(repositoryId: $repositoryId, page: $page, perPage: $perPage, orderBy: $orderBy, query: $query, domain: $domain, starred: $starred, resourceableType: $resourceableType, withNotes: $withNotes) {
					${f}
				}
			}
		`),
		inbox: gql(`
			query LibraryInbox($repositoryId: ID, $page: Int, $perPage: Int, $orderBy: Int, $query: String, $withNotes: Boolean) {
				inbox_links(repositoryId: $repositoryId, page: $page, perPage: $perPage, orderBy: $orderBy, query: $query, withNotes: $withNotes) {
					${f}
				}
			}
		`),
		pages: gql(`
			query LibraryPages($repositoryId: ID, $page: Int, $perPage: Int, $orderBy: Int, $query: String) {
				link_user_pages(repositoryId: $repositoryId, page: $page, perPage: $perPage, orderBy: $orderBy, query: $query) {
					${f}
				}
			}
		`),
		stack: gql(`
			query LibraryStack($id: ID!, $repositoryId: ID, $page: Int, $perPage: Int, $orderBy: Int, $query: String) {
				stack(id: $id) {
					id
					links(repositoryId: $repositoryId, page: $page, perPage: $perPage, orderBy: $orderBy, query: $query) {
						${f}
					}
				}
			}
		`),
	};
}

export const LIST_DOCUMENTS = build(true);
/** The same lists without heart_count and source_saved_at, for a backend that does not have them. */
export const LIST_DOCUMENTS_BASIC = build(false);

/** Whether an error is the backend saying it does not have one of the optional fields. */
export function isMissingOptionalField(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error ?? '');
	return /(heart_count|source_saved_at)/.test(message) && /(doesn't exist|does not exist|undefined field|unknown field)/i.test(message);
}

/** Every Search chip's count in one request (lib/library/model.ts searchCountsDocument). */
export const SEARCH_COUNTS = gql(searchCountsDocument());

/** The smart collections with their counts (the Library's kind tabs), as the web's V2_STACKS. */
export const LIBRARY_STACKS = gql`
	query LibraryStacks {
		stacks { id name slug links_count }
	}
`;
