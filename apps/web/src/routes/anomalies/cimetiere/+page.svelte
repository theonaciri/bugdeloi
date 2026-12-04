<script lang="ts">
import FindingList from '#lib/components/FindingList.svelte'
import type { PageProps } from './$types'

let { data }: PageProps = $props()
</script>

<FindingList {data} />
