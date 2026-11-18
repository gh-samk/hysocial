import type { APIRoute } from "astro";
import { feedResponse } from "../lib/feedRoute.ts";

export const GET: APIRoute = ({ request }) => feedResponse(request, {});
