package com.shiguang.takeout.service;

import com.shiguang.takeout.common.BusinessException;
import com.shiguang.takeout.common.JwtUtil;
import com.shiguang.takeout.common.ResultCode;
import com.shiguang.takeout.dto.UserLoginDTO;
import com.shiguang.takeout.entity.User;
import com.shiguang.takeout.mapper.UserMapper;
import com.shiguang.takeout.vo.UserLoginVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 用户端登录：手机号 + 短信验证码
 *
 * 这个类是全篇最值得看的一段代码：注册和登录被合并成了同一个方法。
 *
 * 为什么可以合并？
 *   手机号 + 验证码的方式里，「能不能证明这个手机号是你的」这一步，
 *   登录和注册是完全一样的。既然已经验证过了，就没必要再让用户填一次表单。
 *
 * 流程：
 *   验证码对不对 → 按手机号查人 → 查不到就插入 → 签发令牌
 *
 * ─────────────────────────────────────────────────────────────
 * ★ 练习 1 已在这里落地（原来固定返回 123456 的那套彻底删掉了）：
 *   1. 验证码改成 SecureRandom 生成的 6 位真随机数
 *   2. sendCode() 只把验证码打印到控制台（模拟发短信），返回值改成 void
 *      —— Controller 根本拿不到码，从类型上堵死「顺手返回给前端」
 *   3. 验证码存在服务端内存 ConcurrentHashMap 里，带 5 分钟过期
 *   4. login() 从服务端自己存的记录里取出来比对，不再相信任何固定值
 *
 *   真实项目请把 codeStore 换成 Redis（设 TTL），并补上「用后即焚」、
 *   同一手机号 60 秒一条、一天 10 条等频率限制。
 *   本教学包为配合 api.http 第 13、14 条连续用同一个码登录，
 *   暂时保留「5 分钟内可复用」，这也是这个简化方案的一个弱点。
 * ─────────────────────────────────────────────────────────────
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class UserAuthService {

    private final UserMapper userMapper;
    private final JwtUtil jwtUtil;

    /** 验证码有效期（分钟），来自 application.yml 的 takeout.sms.code-ttl-minutes */
    @Value("${takeout.sms.code-ttl-minutes:5}")
    private long codeTtlMinutes;

    /** 服务端自己保管验证码：key = 手机号，value = 码 + 过期时间 */
    private final ConcurrentHashMap<String, SmsCode> codeStore = new ConcurrentHashMap<>();

    /** 用 SecureRandom 而不是 Random：后者种子可预测，攻击者能算出下一个验证码 */
    private final SecureRandom random = new SecureRandom();

    private static class SmsCode {
        final String code;
        final long expireAt;

        SmsCode(String code, long expireAt) {
            this.code = code;
            this.expireAt = expireAt;
        }
    }

    /**
     * 发送验证码
     *
     * 真实项目这里应该：
     *   1. 生成 6 位随机数            ← 练习 1 已完成
     *   2. 调用短信服务商接口发出去    ← 这里用控制台打印模拟
     *   3. 存进 Redis，设 5 分钟过期   ← 这里用 ConcurrentHashMap 模拟
     *   4. 做频率限制（同一手机号 60 秒一次、一天 10 次）
     *
     * ★ 关键变化：返回值从 String 改成 void。
     */
    public void sendCode(String phone) {
        if (phone == null || !phone.matches("^1[3-9]\\d{9}$")) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "手机号格式不正确");
        }
        // String.format("%06d", ...) 保证不足 6 位时前面补 0，例如 42 → "000042"
        String code = String.format("%06d", random.nextInt(1_000_000));
        long expireAt = System.currentTimeMillis() + codeTtlMinutes * 60_000L;
        codeStore.put(phone, new SmsCode(code, expireAt));

        // 模拟短信通道：只打印到服务端控制台，绝不写进 HTTP 响应。
        // 控制台文本刻意用纯 ASCII —— Windows 控制台默认 GBK，中文会变乱码，
        // 那样反而看不清验证码。讲解用的中文都放在注释和前端页面里。
        log.info("[SMS SIM] phone={} code={} valid_for={}min", phone, code, codeTtlMinutes);
        System.out.printf("%n  >>> [SMS SIM] phone: %s | code: %s | valid for %d min (see server console)%n%n",
                phone, code, codeTtlMinutes);
    }

    /**
     * ⚠️ 仅教学演示：读取某个手机号当前有效的验证码。
     *
     * 供本机演示台自动填码，由 controller/TeachingController 的开关控制。
     * 生产环境必须删掉这个方法 + TeachingController —— 只要它还在，
     * 任何人都能查到别人的验证码，练习 1 等于白做。
     */
    public String peekCode(String phone) {
        SmsCode sc = codeStore.get(phone);
        if (sc == null) return null;
        if (System.currentTimeMillis() > sc.expireAt) {
            codeStore.remove(phone);
            return null;
        }
        return sc.code;
    }

    /**
     * 登录 / 注册
     */
    public UserLoginVO login(UserLoginDTO dto) {
        // ① 校验验证码：从服务端自己存的记录里取，不再和配置文件里的固定值比对
        SmsCode stored = codeStore.get(dto.getPhone());
        if (stored == null) {
            throw new BusinessException(ResultCode.CODE_ERROR, "请先获取验证码");
        }
        if (System.currentTimeMillis() > stored.expireAt) {
            codeStore.remove(dto.getPhone());
            throw new BusinessException(ResultCode.CODE_ERROR, "验证码已过期，请重新获取");
        }
        if (!stored.code.equals(dto.getCode())) {
            throw new BusinessException(ResultCode.CODE_ERROR, "验证码不正确");
        }
        // 真实项目这里应该 codeStore.remove(phone) —— 用后即焚。
        // 本教学包为配合 api.http 第 13、14 条连续登录，暂时保留到过期为止。

        // ② 按手机号查人
        User user = userMapper.getByPhone(dto.getPhone());
        boolean isNew = false;

        // ③ 查不到 —— 这就是新用户，就地完成注册
        if (user == null) {
            user = new User();
            user.setPhone(dto.getPhone());
            // 昵称自动生成：食光用户 + 手机后四位，例如「食光用户1111」
            user.setName("食光用户" + dto.getPhone().substring(7));
            userMapper.insert(user);
            isNew = true;
        }

        // ④ 签发用户端令牌（用 user-secret，管理端接口验不过）
        String token = jwtUtil.createUserToken(user.getId());
        return new UserLoginVO(token, user.getId(), user.getPhone(), user.getName(), isNew);
    }

    public User getById(Long id) {
        return userMapper.getById(id);
    }
}
