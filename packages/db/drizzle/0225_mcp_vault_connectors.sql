ALTER TABLE "core_mcp_servers" DROP CONSTRAINT "core_mcp_servers_transport_check";--> statement-breakpoint
ALTER TABLE "core_mcp_servers" DROP CONSTRAINT "core_mcp_servers_auth_check";--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD CONSTRAINT "core_mcp_servers_transport_check" CHECK ("core_mcp_servers"."transport" IN ('streamable_http', 'sse', 'vault'));--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD CONSTRAINT "core_mcp_servers_auth_check" CHECK ("core_mcp_servers"."auth" IN ('none', 'bearer', 'headers', 'oauth', 'vault'));