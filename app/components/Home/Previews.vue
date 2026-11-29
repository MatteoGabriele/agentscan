<script setup lang="ts">
const headingId = useId()
</script>

<template>
  <section
    id="what-you-can-look-at"
    :aria-labelledby="headingId"
    class="mx-auto w-full max-w-screen-xl px-4 py-16 md:py-24 scroll-mt-15"
  >
    <h2
      :id="headingId"
      class="text-xs text-ui-muted tracking-wider font-medium text-center mb-6"
    >
      What you can look at
    </h2>

    <div
      class="grid gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1.3fr_1fr] lg:items-center"
    >
      <HomePreviewAccount class="md:col-span-2 lg:col-span-1 lg:order-2" />
      <HomePreviewRepository class="lg:order-1" />
      <HomePreviewEcosystem class="lg:order-3" />
    </div>
  </section>
</template>
