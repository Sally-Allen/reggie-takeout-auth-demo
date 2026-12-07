package com.shiguang.takeout.controller;

import com.shiguang.takeout.common.BusinessException;
import com.shiguang.takeout.common.Result;
import com.shiguang.takeout.service.UserAuthService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * ⚠️⚠️ 仅教学演示用的「作弊通道」，生产环境必须整个删掉 ⚠️⚠️
 *
 * 练习 1 把验证码从 /user/sendCode 的响应里拿掉之后，本机演示台
 * （frontend/index.html）就没法自动填码了 —— 这是刻意制造的不便，
 * 好让你体会「验证码只能由短信通道送达」这件事。
 *
 * 为了不破坏教学演示台的一键体验，这里额外开一个开关：
 *   takeout.teaching-helper = true   → 本机演示台可以查到当前验证码（默认）
 *   takeout.teaching-helper = false  → 纯练习状态，本接口直接拒绝，
 *                                     演示台的「用户端」自动降级成手动填码
 *
 * 请务必想清楚：只要这个接口存在且开启，任何人都能查到任意手机号的
 * 验证码，练习 1 等于白做。上线前删除本类 + 把配置设为 false。
 *
 * 路径故意放在 /demo 下而不是 /user 下：/user/** 会被
 * UserTokenInterceptor 拦截，教学接口不该混进业务拦截器的白名单。
 */
@RestController
@RequestMapping("/demo")
@RequiredArgsConstructor
public class TeachingController {

    private final UserAuthService userAuthService;

    @Value("${takeout.teaching-helper:false}")
    private boolean teachingHelper;

    /** 读取某手机号当前有效的验证码（仅教学） */
    @GetMapping("/sms-code")
    public Result<Map<String, String>> smsCode(@RequestParam String phone) {
        if (!teachingHelper) {
            throw new BusinessException("教学辅助接口未启用（takeout.teaching-helper=false）");
        }
        String code = userAuthService.peekCode(phone);
        if (code == null) {
            throw new BusinessException("该手机号没有有效验证码，请先发送");
        }
        return Result.success(Map.of("code", code));
    }
}
