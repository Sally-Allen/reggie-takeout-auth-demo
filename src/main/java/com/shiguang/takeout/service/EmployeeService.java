package com.shiguang.takeout.service;

import com.shiguang.takeout.common.BusinessException;
import com.shiguang.takeout.common.JwtUtil;
import com.shiguang.takeout.common.ResultCode;
import com.shiguang.takeout.dto.AdminLoginDTO;
import com.shiguang.takeout.dto.PasswordDTO;
import com.shiguang.takeout.entity.Employee;
import com.shiguang.takeout.mapper.EmployeeMapper;
import com.shiguang.takeout.vo.AdminLoginVO;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.concurrent.ConcurrentHashMap;

/**
 * 管理端账号业务：登录、新增账号、改密码
 */
@Service
@RequiredArgsConstructor
public class EmployeeService {

    /** 新增账号时的默认密码 */
    private static final String DEFAULT_PASSWORD = "123456";

    /** ★ 练习 2：同一账号 5 分钟内最多失败 5 次 */
    private static final int MAX_FAILURES = 5;
    private static final long WINDOW_MILLIS = 5 * 60 * 1000L;

    private final EmployeeMapper employeeMapper;
    private final BCryptPasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;

    /**
     * ★ 练习 2 的计数器：key = 登录账号（不管这个账号是否真实存在）。
     *
     * 为什么用 ConcurrentHashMap？
     *   Tomcat 是多线程的，两个请求可能同时给同一个账号计失败次数，
     *   普通 HashMap 会算丢。compute() 对同一个 key 是原子的，安全。
     *
     * 为什么不存数据库 / Redis？
     *   练习只要求单机演示，内存计数最直观。代价是：服务重启后清零、
     *   多实例部署时各算各的。真实项目应该放 Redis 并设 TTL。
     *
     * 为什么连「账号不存在」也要计数？
     *   如果只给存在的账号计数，攻击者用真账号试 5 次会收到「尝试次数过多」，
     *   用不存在的账号试只会收到「账号或密码错误」—— 报错差异又把
     *   知识点 3 讲的「账号枚举」漏洞请回来了。所以一律按 username 计数，
     *   锁定提示也保持统一，不泄露账号是否存在。
     */
    private final ConcurrentHashMap<String, LoginAttempt> attempts = new ConcurrentHashMap<>();

    private static class LoginAttempt {
        int count;
        long windowStart;

        LoginAttempt(int count, long windowStart) {
            this.count = count;
            this.windowStart = windowStart;
        }
    }

    /**
     * 登录：五道关卡（练习 2 在最前面加了「失败次数」这一关）
     *
     * ⓪ 这个账号被锁住了吗
     * ① 账号存在吗
     * ② 密码对得上吗
     * ③ 账号被停用了吗
     * ④ 成功清零 + 签发令牌
     *
     * 注意 ① 和 ② 的报错文案完全一样 —— 这是刻意的，用来防「账号枚举」。
     */
    public AdminLoginVO login(AdminLoginDTO dto) {
        // trim() 去掉用户误输入的首尾空格，计数与查库用同一个 key
        String username = dto.getUsername().trim();

        // ⓪ 练习 2：先看这个账号是不是已经被锁住了
        LoginAttempt attempt = attempts.get(username);
        if (attempt != null) {
            long now = System.currentTimeMillis();
            if (now - attempt.windowStart > WINDOW_MILLIS) {
                attempts.remove(username);          // 5 分钟窗口已过，自动解锁
            } else if (attempt.count >= MAX_FAILURES) {
                throw new BusinessException(ResultCode.TOO_MANY_ATTEMPTS);
            }
        }

        // ① 查账号
        Employee employee = employeeMapper.getByUsername(username);
        if (employee == null) {
            recordFailure(username);
            throw new BusinessException(ResultCode.LOGIN_FAILED);
        }

        // ② 校验密码：不是解密比对，而是把明文再算一遍哈希，比较结果
        if (!passwordEncoder.matches(dto.getPassword(), employee.getPassword())) {
            recordFailure(username);
            throw new BusinessException(ResultCode.LOGIN_FAILED);
        }

        // ③ 校验状态：密码对了，但账号可能已被管理员停用
        //    停用不算「试密码失败」，否则 api.http 第 4 条的文案会被计数污染
        if (employee.getStatus() != null && employee.getStatus() == 0) {
            throw new BusinessException(ResultCode.ACCOUNT_DISABLED);
        }

        // ④ 成功登录 → 失败次数清零（练习 2 提示里明确要求）
        attempts.remove(username);

        // ⑤ 签发令牌。用管理端密钥签名，用户端接口验不过
        String token = jwtUtil.createAdminToken(employee.getId(), employee.getUsername(), employee.getName());
        return new AdminLoginVO(token, employee.getId(), employee.getUsername(), employee.getName(), employee.getRole());
    }

    /**
     * 记一次失败；达到上限时直接抛锁定异常。
     * 这样第 5 次失败就会收到「尝试次数过多」，之后每次都被 ⓪ 拦住，
     * 直到 5 分钟窗口过去自动解锁。
     */
    private void recordFailure(String username) {
        final int[] current = {0};
        attempts.compute(username, (k, a) -> {
            long now = System.currentTimeMillis();
            if (a == null || now - a.windowStart > WINDOW_MILLIS) {
                current[0] = 1;
                return new LoginAttempt(1, now);
            }
            a.count += 1;
            current[0] = a.count;
            return a;
        });
        if (current[0] >= MAX_FAILURES) {
            // 4006：账号临时锁定，和「密码错」区分开，前端可以据此提示「稍后再试」
            throw new BusinessException(ResultCode.TOO_MANY_ATTEMPTS);
        }
    }

    /** 查当前登录人。返回前把密码哈希抹掉，避免跟着响应泄露出去 */
    public Employee getById(Long id) {
        Employee e = employeeMapper.getById(id);
        if (e != null) {
            e.setPassword(null);
        }
        return e;
    }

    /**
     * 新增账号（管理端的「注册」）
     *
     * 三个关键动作：
     *   1. 查重 —— 应用层先挡一次
     *   2. encode —— 明文转哈希，绝不明文入库
     *   3. 兜底 —— 数据库唯一索引 uk_employee_username 挡住并发插入
     */
    public void save(Employee employee) {
        if (!StringUtils.hasText(employee.getUsername())) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "请输入登录账号");
        }
        if (!StringUtils.hasText(employee.getName())) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "请输入姓名");
        }
        if (employeeMapper.countByUsername(employee.getUsername().trim(), null) > 0) {
            throw new BusinessException(ResultCode.ACCOUNT_EXISTS);
        }

        // 没填密码就用默认密码
        String raw = StringUtils.hasText(employee.getPassword()) ? employee.getPassword() : DEFAULT_PASSWORD;

        employee.setUsername(employee.getUsername().trim());
        // ★ 核心：明文 → BCrypt 哈希。同一个密码每次 encode 结果都不同（因为盐随机）
        employee.setPassword(passwordEncoder.encode(raw));
        employee.setRole(StringUtils.hasText(employee.getRole()) ? employee.getRole() : "EMPLOYEE");
        employee.setStatus(employee.getStatus() == null ? 1 : employee.getStatus());

        employeeMapper.insert(employee);
    }

    /**
     * 修改密码
     *
     * 必须先验原密码，否则令牌被盗后攻击者可以直接改密占号。
     */
    public void changePassword(Long id, PasswordDTO dto) {
        Employee employee = employeeMapper.getById(id);
        if (employee == null) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "账号不存在");
        }
        if (!passwordEncoder.matches(dto.getOldPassword(), employee.getPassword())) {
            throw new BusinessException(ResultCode.PASSWORD_ERROR);
        }
        if (dto.getNewPassword().length() < 6) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "新密码至少 6 位");
        }

        Employee update = new Employee();
        update.setId(id);
        update.setPassword(passwordEncoder.encode(dto.getNewPassword()));
        employeeMapper.update(update);
    }
}
