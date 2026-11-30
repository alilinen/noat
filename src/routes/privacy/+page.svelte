<script lang="ts">
  import { privacy } from '#lib/content/privacy.ts';
</script>

<svelte:head>
  <title>Privacy · Noat</title>
  <meta name="description" content="How Noat handles your data and privacy." />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
</svelte:head>

<div class="privacy-page">
  <header><a class="brand" href="/" aria-label="Back to Noat" data-sveltekit-reload><img class="wordmark" src="/noat-logo.svg" width="111" height="30" alt="Noat" /></a><a class="back" href="/" data-sveltekit-reload>Back to app <span aria-hidden="true">↗</span></a></header>
  <main>
    <p class="eyebrow">Your data</p>
    <h1>Privacy policy</h1>
    <p class="updated">Updated {privacy.updated}</p>
    <p class="intro">{privacy.introduction}</p>
    {#each privacy.sections as section}
      <section>
        <h2>{section.title}</h2>
        {#each section.paragraphs as paragraph}<p>{paragraph}</p>{/each}
        {#if section.links}<ul>{#each section.links as link}<li><a href={link.href}>{link.label}</a></li>{/each}</ul>{/if}
      </section>
    {/each}
  </main>
  <footer><a href="/" data-sveltekit-reload>Back to Noat</a></footer>
</div>

<style>
  @font-face { font-family: 'DM Sans'; src: url('/fonts/font-0.woff2') format('woff2'); font-weight: 400; font-display: swap; }
  :global(html) { color-scheme: light dark; }
  :global(body) { margin: 0; background: #eef1f8; color: #202a43; font: 400 16px/1.65 'DM Sans', system-ui, sans-serif; -webkit-text-size-adjust: 100%; }
  :global(*) { box-sizing: border-box; }
  .privacy-page { max-width: 760px; margin: auto; padding: 0 28px; }
  header { min-height: 80px; display: flex; align-items: center; justify-content: space-between; gap: 20px; border-bottom: 1px solid #dce2ec; }
  .brand { display: inline-flex; align-items: center; gap: 8px; }
  .wordmark { width: 111px; height: 30px; }
  .back { font-size: 13px; }
  a { color: #3455da; text-underline-offset: 4px; overflow-wrap: anywhere; }
  a:focus-visible { outline: 2px solid currentColor; outline-offset: 5px; border-radius: 3px; }
  main { padding: 50px 0 30px; }
  .eyebrow { color: #5f6c86; font-size: 13px; margin: 0 0 8px; }
  h1 { font-size: clamp(32px, 6vw, 44px); line-height: 1.15; letter-spacing: -.035em; margin: 0 0 12px; }
  .updated { color: #5f6c86; font-size: 13px; margin: 0 0 32px; }
  .intro { font-size: 18px; }
  section { margin-top: 34px; }
  h2 { font-size: 20px; line-height: 1.3; letter-spacing: -.015em; margin: 0 0 12px; }
  p { margin: 0 0 16px; }
  ul { padding-left: 20px; }
  li { margin: 5px 0; }
  footer { border-top: 1px solid #dce2ec; padding: 22px 0 40px; font-size: 14px; }
  @media (max-width: 480px) { .privacy-page { padding: 0 20px; } main { padding-top: 32px; } }
  @media (prefers-color-scheme: dark) {
    :global(body) { background: #151c1a; color: #e7eee9; }
    a { color: #c6e7a5; }
    .eyebrow, .updated { color: #a4b2a8; }
    header, footer { border-color: #35443b; }
    .wordmark { filter: invert(1); }
  }
</style>
