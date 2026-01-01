import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const NASA_API_BASE = "https://api.nasa.gov";
const NASA_API_KEY = "QtfnfWUUV9krmSSHGIMqjC0R8U2TuujnVeZisH1C";

// Create server instance
const server = new McpServer({
    name: "neostats",
    version: "1.0.0",
    capabilities: {
        resources: {},
        tools: {},
    },
});


// Helper function for making Nasa API requests
async function makeNasaRequest<T>(route: string, params: Object): Promise<T | null> {
    const headers = {
        Accept: "application/json",
    };

    try {
        const url = new URL(route, NASA_API_BASE);
        url.searchParams.set("api_key", NASA_API_KEY);

        Object.entries(params).forEach(([k, v]) =>
            url.searchParams.set(k, String(v))
        );
        
        const response = await fetch(url.href, { headers });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return (await response.json()) as T;
    } catch (error) {
        console.error("Error making Nasa request:", error);
        return null;
    }
}

interface APODData {
    date?: string;
    explanation?: string;
    hdurl?: string;
    media_type?: string;
    service_version?: string;
    title?: string;
    url?: string;
};

interface AsteroidBrief {
    id?: string;
    name?: string;
    details?: string;
    diameterKm?: { min?: number; max?: number };
    hazardous?: boolean;
    approach?: {
        date?: string;
        speedKps?: number;
        missDistanceKm?: number
    };
};

function toBrief(raw: any): AsteroidBrief {
    const diameter = raw.estimated_diameter.kilometers;
    const approach = raw.close_approach_data[0];

    return {
        id: raw.id,
        name: raw.name,
        details: raw.links.self,
        diameterKm: {
            min: diameter.estimated_diameter_min,
            max: diameter.estimated_diameter_max,
        },
        hazardous: raw.is_potentially_hazardous_asteroid,
        approach: {
            date: approach.close_approach_date,
            speedKps: Number(approach.relative_velocity.kilometers_per_second),
            missDistanceKm: Number(approach.miss_distance.kilometers),
        },
    };
}


// Register APOD tool
server.tool(
    "picture-of-the-day",
    "Get astronomy picture of the day",
    {
        date: z.string().date().describe("The date of the APOD image to retrieve"),
    },
    async ({ date }) => {
        const apodRoute = "planetary/apod";
        const data = await makeNasaRequest<APODData>(apodRoute, {
            date
        });

        if (!data) {
            return {
                content: [
                    {
                        type: "text",
                        text: "Failed to retrieve APOD data",
                    },
                ],
            };
        }

        return {
            content: [
                {
                    type: "text",
                    text: JSON.stringify(data)
                }
            ]
        };
    },
);

// Register NeoWs tool
server.tool(
    "NeoWs-data",
    "Get asteroids data from NeoWs API",
    {
        start_date: z.string().date().describe("Start date of NeoWs data search"),
        end_date: z.string().date().describe("End date of NeoWs data search"),
    },
    async ({ start_date, end_date }) => {
        const route = "neo/rest/v1/feed";
        const data = await makeNasaRequest<any>(route, {
            start_date,
            end_date
        });

        if (!data) {
            return {
                content: [
                    {
                        type: "text",
                        text: "Failed to retrieve NeoWs data",
                    },
                ],
            };
        }

        const briefList: AsteroidBrief[] = Object.values(data.near_earth_objects)
            .flat()
            .map(toBrief);

        return {
            content: [
                {
                    type: "text",
                    text: JSON.stringify({
                        count: data.element_count,
                        items: briefList
                    })
                }
            ]
        };
    },
);

async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("Neostats MCP Server running on stdio");
}

main().catch((error) => {
    console.error("Fatal error in main():", error);
    process.exit(1);
});