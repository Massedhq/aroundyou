import { AroundYouClient } from "@around-you/api-client";
import { router } from "expo-router";
import { API_URL } from "./config";
import { secureTokens } from "./secure-tokens";

export const api = new AroundYouClient(API_URL, secureTokens, (...a) => fetch(...a), () => router.replace("/(auth)/welcome"));
