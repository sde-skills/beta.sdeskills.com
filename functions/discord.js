// /discord -> Discord invite. Ad visitors (?src=ad) get their own invite so Discord's
// Server Settings > Invites "Uses" count shows how many ad clicks actually joined.
const INVITES = {
	default: "https://discord.gg/9K84yNM",
	ad: "https://discord.gg/STn5kZEjB7",
};

export function onRequest({ request }) {
	const src = new URL(request.url).searchParams.get("src");
	const target = INVITES[src] || INVITES.default;
	// 302, not 301: browsers cache 301s, and the target depends on the query string
	return Response.redirect(target, 302);
}
