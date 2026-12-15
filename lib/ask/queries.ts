import {gql} from '@apollo/client';

/**
 * The Ask screen's GraphQL (api.betterstacks.com). The month's asks are their own query with
 * errorPolicy 'all' at the call site, so a backend without the fields can't break the screen.
 */
export const QUERY_ASK_USAGE = gql`
	query QUERY_ASK_USAGE {
		user {
			id
			plan_tier
			asks_used_this_month
			asks_limit
			asks_remaining
		}
	}
`;

/** Recent chats, newest first (the web's chat history, page by page). */
export const QUERY_ASK_CHATS = gql`
	query QUERY_ASK_CHATS($page: Int, $perPage: Int) {
		chats(page: $page, perPage: $perPage) {
			chat_uuid
			title
			created_at
			updated_at
		}
	}
`;

/** One chat's messages, oldest first. */
export const QUERY_ASK_CHAT_MESSAGES = gql`
	query QUERY_ASK_CHAT_MESSAGES($uuid: String!, $page: Int, $perPage: Int) {
		chat_messages(chatUuid: $uuid, page: $page, perPage: $perPage) {
			chat_message_uuid
			id
			content
			role
			metadata
			created_at
		}
	}
`;

/** The save an "Ask about this" chat is about: its title for the chip. */
export const QUERY_ASK_ABOUT = gql`
	query QUERY_ASK_ABOUT($id: ID!) {
		link(id: $id) {
			id
			title
			target_url
		}
	}
`;
