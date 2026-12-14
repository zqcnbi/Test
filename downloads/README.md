# 资源下载中心维护说明

网站：<https://nb.baba.lat/downloads/>

## 管理员上传
- 文件存储：本仓库 GitHub Releases。
- 只有仓库所有者或拥有写入权限的 GitHub 账号可以发布 Release 和上传附件；普通访客只能浏览和下载。
- 下载页面读取本仓库最近 100 个正式 Release，支持 APK、ZIP/RAR/7Z/TAR/GZ、PDF、JPG/PNG/GIF/WEBP、MP4/WEBM/MOV/M4V。
- 发布正式 Release 后，刷新下载中心即可显示附件。
- 当本仓库 Releases 暂无可显示附件时，页面会尝试读取 catalog.json 备用目录。

## 上传步骤
1. 打开 <https://github.com/zqcnbi/Test/releases/new>。
2. 创建标签、填写标题和说明。
3. 拖入资源附件并发布正式 Release。
4. 返回 <https://nb.baba.lat/downloads/> 刷新。

注意：只上传拥有合法分发权的文件；APK 建议提供来源说明和 SHA-256 校验值。
