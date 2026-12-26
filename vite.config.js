import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// เริ่มโหลดคำแปลไทยพร้อมโค้ดหลัก ไม่ต้องรอโค้ดหลักโหลดเสร็จก่อน
function preloadThai() {
  return {
    name: 'preload-thai',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const thai = Object.values(bundle).find((file) => file.names?.includes('th.json'))
        if (!thai) throw new Error('preload-thai: th.json is missing from the build')
        const children = `(function(){try{if(localStorage.getItem('tog-lang')==='en')return}catch(e){}var l=document.createElement('link');l.rel='preload';l.as='fetch';l.crossOrigin='anonymous';l.href='/${thai.fileName}';document.head.appendChild(l)})()`
        return [{ tag: 'script', children, injectTo: 'head-prepend' }]
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadThai()],
})
