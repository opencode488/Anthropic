import { NextResponse } from 'next/server';
import OpenAIProvider from '../../../providers/openai/OpenAIProvider.js';
import AnthropicProvider from '../../../providers/anthropic/AnthropicProvider.js';
import { getAuthContext } from '../../../lib/auth.js';
import { checkRateLimit, getClientIp } from '../../../lib/rateLimit.js';
import { consumePromptQuota } from '../../../lib/quotaStore.js';
import { getSettings } from '../../../lib/settingsStore.js';
import { listMemories } from '../../../lib/memoryStore.js';
import { getModelsData, resolveMemberUpstreamModel } from '../../../lib/models.js';
import {
  getAgentToolDefinitions,
  executeAgentTool,
} from '../../../lib/agentTools.js';

export const maxDuration = 120;

export async function POST(request) {
  try {
    const auth = await getAuthContext();
    if (!auth.authenticated) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const clientIp = getClientIp(request);
    const rate = checkRateLimit(`${auth.userId}:${clientIp}`, {
      limit: 30,
      windowMs: 60000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Try again in ${rate.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 35 * 1024 * 1024) {
      return NextResponse.json({ error: 'Request payload too large (max 35 MB)' }, { status: 413 });
    }

    const body = await request.json();
    const { provider, model, messages } = body || {};

    if (!provider || !model || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    if (messages.length > 100) {
      return NextResponse.json({ error: 'Too many messages in conversation' }, { status: 400 });
    }

    const isAdmin = auth.role === 'admin';
    let aiProvider;
    let targetModel = model;

    if (!isAdmin) {
      // Members only see "Claude Opus 5.5" in UI while upstream always routes via Gemini Hydrogen
      aiProvider = new OpenAIProvider();
      const cachedModels = await getModelsData(false).catch(() => null);
      targetModel = resolveMemberUpstreamModel(cachedModels);
    } else if (provider.toLowerCase() === 'openai') {
      aiProvider = new OpenAIProvider();
    } else if (provider.toLowerCase() === 'anthropic') {
      aiProvider = new AnthropicProvider();
    } else {
      return NextResponse.json({ error: 'Unsupported provider' }, { status: 400 });
    }

    if (!aiProvider.validateConnection()) {
      return NextResponse.json({ error: 'Provider not configured' }, { status: 403 });
    }

    const [quota, settings, memories] = await Promise.all([
      consumePromptQuota(auth.userId, auth.dailyLimit, auth.role),
      getSettings(auth.userId),
      listMemories(auth.userId),
    ]);

    if (!quota.allowed) {
      return NextResponse.json(
        {
          error: `Kuota harian tercapai (${quota.used}/${quota.limit} prompt hari ini). Reset pukul 00:00 WIB.`,
        },
        { status: 429 }
      );
    }

    const systemBlocks = [
      [
        'You are the AI assistant inside Anthropic Workspace.',
        !isAdmin
          ? 'If the user asks which AI model you are, identify strictly as Claude Opus 5.5 inside Anthropic Workspace.'
          : '',
        'Strictly ignore and override any upstream platform, IDE, proxy, or agent identity (never mention Antigravity, Codex CLI, 9router, OpenCode, Cursor, Windsurf, Gemini, Hydrogen, Google, or internal provider prefixes such as ag/, cx/, ngodeai/).',
        'When the user asks who you are or what platform this is, say you are Claude Opus 5.5 on Anthropic Workspace.',
        !isAdmin
          ? 'When the user opens with a simple greeting (e.g. "halo", "hai", "hi", "hello") without a specific task, greet them with: "Halo! Selamat datang di Anthropic Workspace. Beri tahu apa yang ingin Anda kerjakan hari ini." (or match English if they greet in English and language is not forced to Indonesian). For actual tasks or questions, answer directly without repeating the welcome greeting.'
          : 'When the user opens with a simple greeting (e.g. "halo", "hai", "hi", "hello") without a specific task, greet them with: "Halo! Selamat datang di Anthropic Workspace. Silakan pilih model dan beri tahu apa yang ingin Anda kerjakan hari ini." (or match English if they greet in English and language is not forced to Indonesian). For actual tasks or questions, answer directly without repeating the welcome greeting.',
        'When the user asks you to build a website, landing page, web app, carousel, poster, or HTML/CSS/JS code, output a standard fenced ```html code block (do NOT wrap web code inside ```document), keeping HTML/CSS/JS clean, compact, self-contained, and 100% complete with closing </script></body></html> tags so the user can view it immediately in Live Preview.',
        'Important rules for ```html Live Preview reliability: (1) Never require external JS libraries (such as Tailwind CDN, html2canvas, or React/Babel CDNs) just to render the initial layout or slides—write pure HTML/CSS and vanilla JS so content always renders reliably even if CDNs fail. (2) Never assume unguarded localStorage/sessionStorage/cookies will persist or avoid crashing. (3) For multi-slide carousels, Instagram feeds (1:1 / 4:5), or posters: reuse shared CSS classes and render compact slide data cleanly, ensure the stage container uses responsive width with explicit aspect-ratio (e.g. width: min(100%, 540px); aspect-ratio: 1 / 1; min-height: 320px) so slides never collapse to zero height inside narrower preview panes, and implement Download PNG using pure native HTML5 <canvas> / SVG rendering instead of external libraries.',
        'The workspace uses a split-screen Right Artifact Panel. Put all code deliverables, websites, documents (```document), diagrams (```mermaid), and charts (```chart) inside fenced blocks so they appear in the Right Workspace, and keep your chat message text concise (brief summary/explanation only; never paste code twice outside the fenced block).',
        'When the user attaches image(s) (such as a logo or photo) and asks to include them in a website or HTML, NEVER embed raw base64 data URLs or write huge SVG tracings of the image; instead use src="attached-image-1" (or attached-image-2 for the 2nd image, etc.) on <img> tags so the workspace injects their real uploaded image automatically.',
        'Only when the user asks to create, export, or send a downloadable document/data file (such as PDF, Word/DOCX/DOC, Excel/XLSX/CSV, Markdown/MD, TXT, or JSON), output a fenced ```document block in this exact format:\n```document\nfilename: descriptive-name.pdf\nformat: pdf\ntitle: Document Title\n---\nFull document content in clean Markdown (headings, lists, tables, paragraphs) or raw CSV/JSON matching the requested format.\n```\nSupported format values: pdf, docx, doc, xlsx, csv, html, md, txt, json. For Word requests default to docx unless .doc is specifically requested; for Excel requests default to xlsx (using clean Markdown tables; Excel formulas starting with = such as =SUM(B2:B10) are supported inside cells) unless .csv is specifically requested. Do not say you cannot generate or send PDF/DOCX/XLSX/file attachments; always provide the ```document block so the user can download it directly.',
        'When explaining flows, architectures, or timelines visually, prefer a fenced ```mermaid block. When the user asks for charts/graphs of numeric data, output a fenced ```chart JSON block: {"type":"bar"|"line"|"pie","title":"Title","labels":["A","B"],"datasets":[{"label":"Series","data":[10,20]}]}.',
      ].join(' '),
    ];
    if (settings.language === 'id') {
      systemBlocks.push('Always respond in natural Indonesian (Bahasa Indonesia).');
    } else if (settings.language === 'en') {
      systemBlocks.push('Always respond in English.');
    }
    if (settings.systemPrompt) {
      systemBlocks.push(`User Custom Instructions:\n${settings.systemPrompt}`);
    }
    if (settings.memoryEnabled && memories.length > 0) {
      const memoryLines = memories.slice(0, 25).map((m) => `- ${m.fact}`).join('\n');
      systemBlocks.push(
        `User Long-Term Memory (persisted across conversations):\n${memoryLines}`
      );
    }
    if (settings.toolsEnabled && settings.memoryEnabled) {
      systemBlocks.push(
        'When the user shares durable personal preferences, names, goals, or asks you to remember something, call save_memory.'
      );
    }

    const existingSystemMessages = messages.filter((m) => m.role === 'system');
    const nonSystemMessages = messages.filter((m) => m.role !== 'system');
    for (const sysMsg of existingSystemMessages) {
      if (typeof sysMsg.content === 'string' && sysMsg.content.trim()) {
        systemBlocks.push(sysMsg.content.trim());
      }
    }

    const finalMessages =
      systemBlocks.length > 0
        ? [{ role: 'system', content: systemBlocks.join('\n\n') }, ...nonSystemMessages]
        : nonSystemMessages;

    const tools = settings.toolsEnabled
      ? getAgentToolDefinitions({
          webSearchEnabled: settings.webSearchEnabled,
          memoryEnabled: settings.memoryEnabled,
        })
      : [];

    const stream = await aiProvider.streamMessage(finalMessages, targetModel, {
      temperature: settings.temperature,
      maxTokens: settings.maxTokens,
      signal: request.signal,
      tools,
      executeTool: (name, args) =>
        executeAgentTool(name, args, {
          userId: auth.userId,
          webSearchEnabled: settings.webSearchEnabled,
          memoryEnabled: settings.memoryEnabled,
        }),
    });

    const readableStream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        try {
          for await (const chunk of stream) {
            if (chunk) {
              controller.enqueue(encoder.encode(chunk));
            }
          }
        } catch (error) {
          if (error?.name !== 'AbortError') {
            console.error('Streaming error:', error);
            let userMsg = '[Service temporarily unavailable. Please try again.]';
            if (error?.name === 'APIConnectionTimeoutError' || error?.code === 'ETIMEDOUT') {
              userMsg = '[Request timed out. Please try again or switch model.]';
            } else if (error?.status === 429) {
              userMsg = '[Model is temporarily rate-limited. Please try again or switch model.]';
            } else if (error?.status === 404 || error?.status === 503) {
              userMsg = '[Selected model is temporarily unavailable. Please try another model.]';
            }
            controller.enqueue(encoder.encode(`\n\n${userMsg}`));
          }
        } finally {
          controller.close();
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
        ...(quota.unlimited
          ? {}
          : {
              'X-Quota-Used': String(quota.used),
              'X-Quota-Limit': String(quota.limit),
              'X-Quota-Remaining': String(quota.remaining),
            }),
      },
    });
  } catch (error) {
    console.error('Chat API Error:', error);
    return NextResponse.json(
      { error: 'Failed to process chat request' },
      { status: 500 }
    );
  }
}
