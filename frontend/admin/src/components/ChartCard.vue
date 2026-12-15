<template>
  <div class="chart-card">
    <div class="chart-head">
      <span class="chart-title">{{ title }}</span>
      <span class="chart-tip">{{ tip }}</span>
    </div>
    <div v-show="hasData" ref="host" class="chart-body"></div>
    <div v-if="!hasData" class="chart-empty">{{ emptyText }}</div>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([BarChart, LineChart, PieChart, GridComponent, LegendComponent, TitleComponent, TooltipComponent, CanvasRenderer]);

const props = defineProps({
  title: { type: String, required: true },
  tip: { type: String, default: '' },
  option: { type: Object, default: () => ({}) },
  hasData: { type: Boolean, default: true },
  emptyText: { type: String, default: '暂无数据' },
});

const host = ref(null);
let chart = null;
let observer = null;

function render() {
  if (!host.value || !props.hasData) return;
  if (!chart) chart = echarts.init(host.value);
  // 统一放大图表内文字，避免坐标轴和标签过小。
  chart.setOption({ textStyle: { fontSize: 14 }, ...props.option }, true);
  chart.resize();
}

onMounted(async () => {
  await nextTick();
  render();
  observer = new ResizeObserver(() => chart && chart.resize());
  if (host.value) observer.observe(host.value);
});

watch(
  () => props.option,
  async () => {
    await nextTick();
    render();
  },
  { deep: true },
);

watch(
  () => props.hasData,
  async () => {
    await nextTick();
    if (props.hasData) render();
  },
);

onBeforeUnmount(() => {
  observer?.disconnect();
  chart?.dispose();
  chart = null;
});
</script>
