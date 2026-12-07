import { gql } from '~/gql';

export const CONVERSATION_COUNTS = gql(`
  query ConversationCounts(
    $only: String
    $channelId: String
    $brandId: String
    $awaitingResponse: String
    $withSurvey: String
    $unread: String
  ) {
    conversationCounts(
      only: $only
      channelId: $channelId
      brandId: $brandId
      awaitingResponse: $awaitingResponse
      withSurvey: $withSurvey
      unread: $unread
    )
  }
`);

export const INBOX_SIDEBAR_WORK_COUNTS = gql(`
  query FrontlineInboxSidebarWorkCounts($unread: String) {
    conversationCounts(unread: $unread)
  }
`);

export const INBOX_UNREAD_CONVERSATION_COUNT = gql(`
  query FrontlineInboxUnreadConversationCount {
    conversationsTotalCount(unread: "true")
  }
`);

export const CONVERSATION_FILTER_COUNTS = gql(`
  query FrontlineInboxConversationFilterCounts(
    $channelId: String
    $integrationId: String
    $integrationType: String
    $brandId: String
    $startDate: String
    $endDate: String
    $closedAtFrom: String
    $closedAtTo: String
    $searchValue: String
  ) {
    unresolved: conversationsTotalCount(
      channelId: $channelId
      integrationId: $integrationId
      integrationType: $integrationType
      brandId: $brandId
      startDate: $startDate
      endDate: $endDate
      closedAtFrom: $closedAtFrom
      closedAtTo: $closedAtTo
      searchValue: $searchValue
    )
    conversationCounts(
      channelId: $channelId
      integrationId: $integrationId
      integrationType: $integrationType
      brandId: $brandId
      startDate: $startDate
      endDate: $endDate
      closedAtFrom: $closedAtFrom
      closedAtTo: $closedAtTo
      searchValue: $searchValue
    )
  }
`);
