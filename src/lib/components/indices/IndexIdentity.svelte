<script lang="ts">
  let { code, name }: { code: string; name?: string } = $props();
</script>
<span class="currency"><img class="flag" src={`/flags/${code}.svg`} width="34" height="34" alt="" loading="lazy" draggable="false" /><span><strong>{code}</strong>{#if name}<small>{name}</small>{/if}</span></span>
