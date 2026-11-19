# 项目实现记录与阅读索引

- [接口文档（前端对接版）](API_REFERENCE.md)：全部接口的方法/路径/鉴权/请求/响应/错误码与通用约定。
- [阿里云部署教程（归档备选）](DEPLOY_ALIYUN.md)：ACR + SAE Serverless + RDS + 云效 Flow 的 Serverless 链路学习参考。
- [部署教程·最终方案](DEPLOY_SERVER.md)：轻量服务器 + docker-compose.prod.yml 四容器全家桶（约 99 元/年），含购买、加速器、ACR 拉镜像、验收、运维与 CI/CD 衔接。

- [管理端前端当前状态](ADMIN_FRONTEND_STATUS.md)：后台页面、API 对接、启动和限制。
- [S18–S20、S23：用户端前端原型](WEB_FRONTEND_STATUS.md)（已过期，仅作历史参考；现状见下条）
- [S18–S20、S22–S23、S25：用户端接入真实 API](STEP_S18-S25_WEB.md)：演示数据已全部删除，浏览器验收记录。
- [后端架构导览](BACKEND_ARCHITECTURE.md)：前端同学版目录地图、请求流程和关键代码解释。
- [批量导入操作说明](BULK_IMPORT.md)：管理员粘贴、预览并确认入库的前后端接口流程。
- [S02：后端骨架](STEP_S02.md)
- [S03：数据库模型与迁移](STEP_S03.md)
- [S04：认证核心](STEP_S04.md)
- [S05：管理端用户管理](STEP_S05.md)
- [S06：公共题库管理 API](STEP_S06.md)
- [S07：公共题更新传播](STEP_S07.md)
- [S08：用户端公共库浏览 API](STEP_S08.md)
- [S09：粘贴文本解析与预览](STEP_S09.md)
- [S10：粘贴导入联调验收](STEP_S10.md)（进行中，待真实模型联调）
- [S11：导入预览查重与软删除](STEP_S11.md)
- [S11 状态记录](S11_STATUS.md)
- [S09–S10 流程改动记录](S09-S10_STATUS.md)
- [S12：个人分类/题目 CRUD API](STEP_S12.md)
- [S13：排序与收藏 API](STEP_S13.md)
- [S14：公共题导入个人库](STEP_S14.md)
- [S15：用户投稿 API](STEP_S15.md)
- [S16：管理端审核 API](STEP_S16.md)
- [S17：AI 对话 SSE 接口](STEP_S17.md)（待真实模型流式验证）
- [S29：管理端审核中心页](STEP_S29.md)
- [实施计划](IMPLEMENTATION_PLAN.md)：全项目步骤状态和接口约定。

从 S05 起，每个完成的步骤都应在 `docs/STEP_Sxx.md` 写操作、原理和验证记录；代码注释优先使用中文，必要的标准名称、协议字段与 API 标识保留原文。
