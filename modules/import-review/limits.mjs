const MiB=1024*1024;
export function uploadLimit(mime=''){
 const image=/^image\//.test(mime);
 return {bytes:(image?32:25)*MiB,message:image?'Images are limited to 32 MB each.':'Audio clips are limited to 25 MB.'};
}
